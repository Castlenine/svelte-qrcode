import type { DecodedQr } from "#test-helpers/decode-qr.js";
import type { EncodeOptions, QrMatrix } from "./encode.js";
import type { EncodingMode, ErrorCorrectionLevel } from "#lib/qrcode/types.js";

import { beforeAll, describe, expect, it } from "vitest";

import { decodeRgba, ensureZxing, matrixToRgba } from "#test-helpers/decode-qr.js";

import { encodeQrCode, isFinderPatternModule } from "./encode.js";

// ─── Fixtures ─────────────────────────────────────────────────────────────────

const LEVELS = ["L", "M", "Q", "H"] as const;
const MODES = ["numeric", "alphanumeric", "byte"] as const;

const NUMERIC_ALPHABET = "0123456789";
// Starts with letters so every prefix of length >= 1 contains a non-digit (alphanumeric, never numeric)
const ALPHANUMERIC_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 $%*+-./:";
// Lowercase ASCII: one byte per character in byte mode
const BYTE_ALPHABET = "abcdefghijklmnopqrstuvwxyz";

/** ISO/IEC 18004 Table 7 character capacities, indexed [version][level] = [numeric, alphanumeric, byte]. */
const CAPACITIES: Readonly<Record<number, Readonly<Record<ErrorCorrectionLevel, readonly [number, number, number]>>>> =
	{
		1: { H: [17, 10, 7], L: [41, 25, 17], M: [34, 20, 14], Q: [27, 16, 11] },
		2: { H: [34, 20, 14], L: [77, 47, 32], M: [63, 38, 26], Q: [48, 29, 20] },
		9: { H: [235, 143, 98], L: [552, 335, 230], M: [432, 262, 180], Q: [312, 189, 130] },
		10: { H: [288, 174, 119], L: [652, 395, 271], M: [513, 311, 213], Q: [364, 221, 151] },
		26: { H: [1425, 864, 593], L: [3283, 1990, 1367], M: [2544, 1542, 1059], Q: [1804, 1094, 751] },
		27: { H: [1501, 910, 625], L: [3517, 2132, 1465], M: [2701, 1637, 1125], Q: [1933, 1172, 805] },
		40: { H: [3057, 1852, 1273], L: [7089, 4296, 2953], M: [5596, 3391, 2331], Q: [3993, 2420, 1663] },
	};

const CAPACITY_VERSIONS = [1, 2, 9, 10, 26, 27, 40] as const;
const DECODE_VERSIONS = [1, 2, 7, 9, 10, 14, 15, 23, 26, 27, 40] as const;

/** ISO/IEC 18004 Table 2 mode indicators (4 bits). */
const MODE_INDICATORS: Readonly<Record<EncodingMode, number>> = { alphanumeric: 0b0010, byte: 0b0100, numeric: 0b0001 };

/** ISO/IEC 18004 Table 10 data mask conditions: the module at (row, column) is inverted when the condition holds. */
const DATA_MASKS: readonly ((row: number, column: number) => boolean)[] = [
	(row, column) => (row + column) % 2 === 0,
	(row) => row % 2 === 0,
	(_, column) => column % 3 === 0,
	(row, column) => (row + column) % 3 === 0,
	(row, column) => (Math.floor(row / 2) + Math.floor(column / 3)) % 2 === 0,
	(row, column) => ((row * column) % 2) + ((row * column) % 3) === 0,
	(row, column) => (((row * column) % 2) + ((row * column) % 3)) % 2 === 0,
	(row, column) => (((row + column) % 2) + ((row * column) % 3)) % 2 === 0,
];

const UTF8_ENCODER = new TextEncoder();
const UTF8_DECODER = new TextDecoder();

/** Any error message except an internal invariant violation (see `assertInvariant`). */
const CONSUMER_INPUT_ERROR = /^(?!svelte-qrcode invariant violated)/;

// ─── Helpers ──────────────────────────────────────────────────────────────────

function makeData(mode: EncodingMode, length: number): string {
	const ALPHABET_BY_MODE = { alphanumeric: ALPHANUMERIC_ALPHABET, byte: BYTE_ALPHABET, numeric: NUMERIC_ALPHABET };
	const ALPHABET = ALPHABET_BY_MODE[mode];

	return ALPHABET.repeat(Math.ceil(length / ALPHABET.length)).slice(0, length);
}

function getCapacity(version: number, level: ErrorCorrectionLevel, mode: EncodingMode): number {
	return CAPACITIES[version][level][MODES.indexOf(mode)];
}

function encode(options: Partial<EncodeOptions> & Pick<EncodeOptions, "data">): QrMatrix {
	return encodeQrCode({ errorCorrectionLevel: "M", shouldPrependUtf8Bom: false, typeNumber: 0, ...options });
}

/** Calls the encoder with deliberately invalid, untyped options. */
function encodeUnchecked(options: Record<string, unknown>): QrMatrix {
	return encodeQrCode({
		data: "HELLO",
		errorCorrectionLevel: "M",
		shouldPrependUtf8Bom: false,
		typeNumber: 0,
		...options,
	} as unknown as EncodeOptions);
}

/**
 * Renders the matrix at 4 px per module with a 4-module white quiet zone and decodes it with ZXing.
 * Throws (failing the calling test) when ZXing cannot decode the symbol.
 */
async function decodeMatrix(matrix: QrMatrix): Promise<DecodedQr> {
	const DECODED = await decodeRgba(matrixToRgba(matrix, 4, 4));

	if (DECODED == null) throw new Error(`ZXing could not decode the version ${matrix.version} symbol`);

	return DECODED;
}

/**
 * Mode indicator of the first segment: the first 4 data bits, which sit in the bottom-right 2×2 corner (never a
 * function pattern) in the order (n-1, n-1), (n-1, n-2), (n-2, n-1), (n-2, n-2), unmasked with the decoder's mask.
 */
function getFirstModeIndicator(matrix: QrMatrix, dataMask: number): number {
	const LAST = matrix.size - 1;
	const POSITIONS = [
		[LAST, LAST],
		[LAST, LAST - 1],
		[LAST - 1, LAST],
		[LAST - 1, LAST - 1],
	] as const;

	return POSITIONS.reduce((indicator, [row, column]) => {
		const BIT = getModule(matrix, row, column) ^ (DATA_MASKS[dataMask](row, column) ? 1 : 0);

		return (indicator << 1) | BIT;
	}, 0);
}

function getThrownError(action: () => unknown): Error | undefined {
	try {
		action();
	} catch (error) {
		return error instanceof Error ? error : new Error(`Non-Error thrown: ${String(error)}`);
	}

	return undefined;
}

function getModule(matrix: QrMatrix, row: number, column: number): number {
	return matrix.modules[row * matrix.size + column];
}

// ─── Tests ────────────────────────────────────────────────────────────────────

describe("encodeQrCode", () => {
	beforeAll(async () => {
		await ensureZxing();
	});

	describe("matrix shape", () => {
		it.each([
			[1, 21],
			[2, 25],
			[10, 57],
			[40, 177],
		] as const)("version %i has size %i and size * size modules of 0 or 1", (version, expectedSize) => {
			const MATRIX = encode({ data: "HELLO", typeNumber: version });

			expect(MATRIX.version).toBe(version);
			expect(MATRIX.size).toBe(expectedSize);
			expect(MATRIX.modules.length).toBe(expectedSize * expectedSize);
			expect(MATRIX.modules.every((module) => module === 0 || module === 1)).toBe(true);
		});

		it("lays out modules row-major with 1 = dark: the three finder patterns sit at the corners", () => {
			const MATRIX = encode({ data: "HELLO WORLD", typeNumber: 2 });
			const SIZE = MATRIX.size;
			// 7x7 finder pattern: dark ring, light ring, 3x3 dark core
			const EXPECTED_FINDER = [
				[1, 1, 1, 1, 1, 1, 1],
				[1, 0, 0, 0, 0, 0, 1],
				[1, 0, 1, 1, 1, 0, 1],
				[1, 0, 1, 1, 1, 0, 1],
				[1, 0, 1, 1, 1, 0, 1],
				[1, 0, 0, 0, 0, 0, 1],
				[1, 1, 1, 1, 1, 1, 1],
			];
			const ORIGINS = [
				[0, 0],
				[0, SIZE - 7],
				[SIZE - 7, 0],
			] as const;

			ORIGINS.forEach(([originRow, originColumn]) => {
				const ACTUAL = EXPECTED_FINDER.map((patternRow, rowOffset) =>
					patternRow.map((_, columnOffset) => getModule(MATRIX, originRow + rowOffset, originColumn + columnOffset)),
				);

				expect(ACTUAL).toEqual(EXPECTED_FINDER);
			});

			// Separators next to the top-left finder are light
			expect(getModule(MATRIX, 7, 0)).toBe(0);
			expect(getModule(MATRIX, 0, 7)).toBe(0);
			// The dark module always sits at (4 * version + 9, 8)
			expect(getModule(MATRIX, 4 * 2 + 9, 8)).toBe(1);
		});
	});

	describe("mode detection", () => {
		it.each([
			["0123456789", "numeric"],
			["7", "numeric"],
			["HELLO", "alphanumeric"],
			["HELLO WORLD $%*+-./:", "alphanumeric"],
			["12A", "alphanumeric"],
			["hello", "byte"],
			["HELLO!", "byte"],
			["HELLO#", "byte"],
			["١٢", "byte"],
			["123٠", "byte"],
			["héllo", "byte"],
		] as const)("%j is encoded in %s mode", async (data, expectedMode) => {
			const MATRIX = encode({ data });
			const DECODED = await decodeMatrix(MATRIX);

			expect(MATRIX.mode).toBe(expectedMode);
			expect(getFirstModeIndicator(MATRIX, DECODED.dataMask)).toBe(MODE_INDICATORS[expectedMode]);
			expect(DECODED.bytes).toEqual(UTF8_ENCODER.encode(data));
		});
	});

	describe("UTF-8 byte mode", () => {
		it.each([
			["emoji (surrogate pair)", "😀"],
			["U+0080", "\u0080"],
			["U+0800", "ࠀ"],
			["U+FFFF", "￿"],
			["mixed scripts", "héllo 世界 😀 Ω"],
		])("round-trips %s", async (_, data) => {
			const MATRIX = encode({ data });
			const DECODED = await decodeMatrix(MATRIX);

			expect(MATRIX.mode).toBe("byte");
			expect(DECODED.bytes).toEqual(UTF8_ENCODER.encode(data));
			expect(UTF8_DECODER.decode(DECODED.bytes)).toBe(data);
		});
	});

	describe("UTF-8 byte order mark", () => {
		const BOM = [0xef, 0xbb, 0xbf];

		it("prepends EF BB BF to non-ASCII byte-mode data when requested", async () => {
			const DATA = "héllo wörld";
			const DECODED = await decodeMatrix(encode({ data: DATA, shouldPrependUtf8Bom: true }));

			expect([...DECODED.bytes]).toEqual([...BOM, ...UTF8_ENCODER.encode(DATA)]);
		});

		it("does not prepend a BOM when not requested", async () => {
			const DATA = "héllo wörld";
			const DECODED = await decodeMatrix(encode({ data: DATA, shouldPrependUtf8Bom: false }));

			expect([...DECODED.bytes]).toEqual([...UTF8_ENCODER.encode(DATA)]);
		});

		it.each([
			["pure ASCII byte-mode data", "hello world", "byte"],
			["alphanumeric data", "HELLO WORLD", "alphanumeric"],
			["numeric data", "0123456789", "numeric"],
		] as const)("does not prepend a BOM to %s even when requested", async (_, data, expectedMode) => {
			const MATRIX = encode({ data, shouldPrependUtf8Bom: true });
			const DECODED = await decodeMatrix(MATRIX);

			expect(MATRIX.mode).toBe(expectedMode);
			expect([...DECODED.bytes]).toEqual([...UTF8_ENCODER.encode(data)]);
		});
	});

	describe("version selection", () => {
		it("picks the smallest version that fits when typeNumber is 0", () => {
			expect(encode({ data: "HELLO", errorCorrectionLevel: "L" }).version).toBe(1);
			expect(encode({ data: makeData("byte", 18), errorCorrectionLevel: "L" }).version).toBe(2);
			expect(encode({ data: makeData("byte", 15), errorCorrectionLevel: "M" }).version).toBe(2);
		});

		it("uses an explicit typeNumber that fits as-is", () => {
			expect(encode({ data: "HELLO", typeNumber: 5 }).version).toBe(5);
			expect(encode({ data: "HELLO", typeNumber: 23 }).version).toBe(23);
			expect(encode({ data: "HELLO", typeNumber: 40 }).size).toBe(177);
		});

		it("accepts a typeNumber equal to the exact minimum version", () => {
			// 18 bytes exceed version 1-L (17), fit version 2-L (32)
			expect(encode({ data: makeData("byte", 18), errorCorrectionLevel: "L", typeNumber: 2 }).version).toBe(2);
		});

		it("throws, naming the minimum version, when an explicit typeNumber is too small", () => {
			expect(() => encode({ data: makeData("byte", 18), errorCorrectionLevel: "L", typeNumber: 1 })).toThrow(
				'Data needs version 2 or higher at error correction level "L", but typeNumber is 1',
			);
			expect(() => encode({ data: makeData("numeric", 653), errorCorrectionLevel: "L", typeNumber: 9 })).toThrow(
				'Data needs version 11 or higher at error correction level "L", but typeNumber is 9',
			);
			expect(() => encode({ data: makeData("alphanumeric", 911), errorCorrectionLevel: "H", typeNumber: 27 })).toThrow(
				'Data needs version 28 or higher at error correction level "H", but typeNumber is 27',
			);
		});
	});

	describe("result metadata", () => {
		it.each(LEVELS)("returns errorCorrectionLevel %s unchanged and an integer mask pattern 0-7", (level) => {
			const MATRICES = ["0123", "HELLO WORLD", "hello", "https://example.com/?q=1"].map((data) =>
				encode({ data, errorCorrectionLevel: level }),
			);

			MATRICES.forEach((matrix) => {
				expect(matrix.errorCorrectionLevel).toBe(level);
				expect(Number.isInteger(matrix.maskPattern)).toBe(true);
				expect(matrix.maskPattern).toBeGreaterThanOrEqual(0);
				expect(matrix.maskPattern).toBeLessThanOrEqual(7);
			});
		});

		it("is deterministic: the same input yields an identical matrix", () => {
			const OPTIONS: EncodeOptions = {
				data: "Déterminisme 123",
				errorCorrectionLevel: "Q",
				shouldPrependUtf8Bom: true,
				typeNumber: 0,
			};

			const FIRST = encodeQrCode(OPTIONS);
			const SECOND = encodeQrCode({ ...OPTIONS });

			expect(SECOND).toEqual(FIRST);
		});

		it("is deterministic across many inputs and repeated runs", () => {
			const INPUTS = ["0123456789", "HELLO WORLD", "hello world", "héllo", "😀", "https://example.com", "A", "42"];
			const DIFFERING = INPUTS.flatMap((data, inputIndex) => {
				const OPTIONS = { data, errorCorrectionLevel: LEVELS[inputIndex % LEVELS.length] };
				const REFERENCE = encode(OPTIONS);
				const REPEATS = Array.from({ length: 4 }, () => encode(OPTIONS));

				return REPEATS.some(
					(matrix) =>
						matrix.maskPattern !== REFERENCE.maskPattern ||
						!matrix.modules.every((module, index) => module === REFERENCE.modules[index]),
				)
					? [data]
					: [];
			});

			expect(DIFFERING).toEqual([]);
		});
	});

	describe("capacity boundaries (ISO/IEC 18004 Table 7)", () => {
		const CASES = CAPACITY_VERSIONS.flatMap((version) =>
			LEVELS.flatMap((level) => MODES.map((mode) => [version, level, mode] as const)),
		);

		it.each(CASES)("version %i-%s %s: exact capacity fits, one more character does not", (version, level, mode) => {
			const CAPACITY = getCapacity(version, level, mode);
			const AT_CAPACITY = makeData(mode, CAPACITY);
			const OVER_CAPACITY = makeData(mode, CAPACITY + 1);

			const AUTO = encode({ data: AT_CAPACITY, errorCorrectionLevel: level });

			expect(AUTO.mode).toBe(mode);
			expect(AUTO.version).toBe(version);
			expect(encode({ data: AT_CAPACITY, errorCorrectionLevel: level, typeNumber: version }).version).toBe(version);

			if (version === 40) {
				const THROWN = getThrownError(() => encode({ data: OVER_CAPACITY, errorCorrectionLevel: level }));

				expect(THROWN?.constructor).toBe(Error);
				expect(THROWN?.message).toMatch(CONSUMER_INPUT_ERROR);

				return;
			}

			expect(encode({ data: OVER_CAPACITY, errorCorrectionLevel: level }).version).toBe(version + 1);
			expect(() => encode({ data: OVER_CAPACITY, errorCorrectionLevel: level, typeNumber: version })).toThrow(
				`Data needs version ${version + 1} or higher at error correction level "${level}", but typeNumber is ${version}`,
			);
		});

		it("rejects 4297 alphanumeric characters at L and accepts 4296", () => {
			expect(encode({ data: makeData("alphanumeric", 4296), errorCorrectionLevel: "L" }).version).toBe(40);
			const THROWN = getThrownError(() => encode({ data: makeData("alphanumeric", 4297), errorCorrectionLevel: "L" }));

			expect(THROWN?.constructor).toBe(Error);
			expect(THROWN?.message).toMatch(CONSUMER_INPUT_ERROR);
		});
	});

	describe("round-trip decode", () => {
		const CASES = DECODE_VERSIONS.flatMap((version) =>
			LEVELS.flatMap((level) => MODES.map((mode) => [version, level, mode] as const)),
		);

		it.each(CASES)("version %i-%s %s decodes back to the input", async (version, level, mode) => {
			// Fill tabulated versions to capacity; for the others use the version-2 capacity, which always fits
			const LENGTH = version in CAPACITIES ? getCapacity(version, level, mode) : getCapacity(2, level, mode);
			const DATA = makeData(mode, LENGTH);
			const MATRIX = encode({ data: DATA, errorCorrectionLevel: level, typeNumber: version });
			const DECODED = await decodeMatrix(MATRIX);

			expect(MATRIX.version).toBe(version);
			expect(MATRIX.mode).toBe(mode);
			expect(DECODED.bytes).toEqual(UTF8_ENCODER.encode(DATA));
			expect(DECODED.version).toBe(version);
			expect(DECODED.ecLevel).toBe(level);
			expect(getFirstModeIndicator(MATRIX, DECODED.dataMask)).toBe(MODE_INDICATORS[mode]);
		});

		it("decodes a typical URL in byte mode at the auto-selected version", async () => {
			const DATA = "https://example.com/path?query=value&other=1";
			const MATRIX = encode({ data: DATA, errorCorrectionLevel: "H" });
			const DECODED = await decodeMatrix(MATRIX);

			expect(DECODED.bytes).toEqual(UTF8_ENCODER.encode(DATA));
			expect(DECODED.version).toBe(MATRIX.version);
			expect(DECODED.ecLevel).toBe("H");
		});

		it("reports the version and level it encoded at, as read back by the decoder", async () => {
			const MATRICES = LEVELS.map((level) => encode({ data: "hello world", errorCorrectionLevel: level }));
			const DECODED = await Promise.all(MATRICES.map((matrix) => decodeMatrix(matrix)));

			expect(DECODED.map(({ ecLevel, version }) => `${version}-${ecLevel}`)).toEqual(
				MATRICES.map(({ errorCorrectionLevel, version }) => `${version}-${errorCorrectionLevel}`),
			);
			expect(DECODED.map(({ dataMask }) => dataMask)).toEqual(MATRICES.map(({ maskPattern }) => maskPattern));
		});
	});

	describe("invalid input", () => {
		it.each([
			["empty data", { data: "" }],
			["non-string data (number)", { data: 12_345 }],
			["non-string data (null)", { data: null }],
			["non-string data (undefined)", { data: undefined }],
			["typeNumber 41", { typeNumber: 41 }],
			["typeNumber -1", { typeNumber: -1 }],
			["typeNumber 1.5", { typeNumber: 1.5 }],
			['typeNumber "5"', { typeNumber: "5" }],
			["typeNumber NaN", { typeNumber: Number.NaN }],
			['errorCorrectionLevel "X"', { errorCorrectionLevel: "X" }],
			['errorCorrectionLevel "l" (lowercase)', { errorCorrectionLevel: "l" }],
			["errorCorrectionLevel undefined", { errorCorrectionLevel: undefined }],
		])("throws a descriptive Error (not an internal invariant violation) for %s", (_, options) => {
			const THROWN = getThrownError(() => encodeUnchecked(options));

			// A plain Error from validation, not a TypeError from a crash further down the pipeline
			expect(THROWN?.constructor).toBe(Error);
			// Invalid consumer input is rejected up front; invariant violations are reserved for programmer errors
			expect(THROWN?.message).toMatch(CONSUMER_INPUT_ERROR);
		});

		it.each([
			["numeric at L", "numeric", "L", 7090],
			["byte at L", "byte", "L", 2954],
			["byte at H", "byte", "H", 1274],
			["alphanumeric at Q", "alphanumeric", "Q", 2421],
		] as const)("throws when data exceeds version 40 capacity (%s)", (_, mode, level, length) => {
			const THROWN = getThrownError(() => encode({ data: makeData(mode, length), errorCorrectionLevel: level }));

			expect(THROWN?.constructor).toBe(Error);
			expect(THROWN?.message).toMatch(CONSUMER_INPUT_ERROR);
		});

		it.each([
			["7090 digits at version 40-L", { data: makeData("numeric", 7090), errorCorrectionLevel: "L", typeNumber: 40 }],
			["7090 digits at auto version", { data: makeData("numeric", 7090), errorCorrectionLevel: "L" }],
			["10000 bytes", { data: makeData("byte", 10_000), errorCorrectionLevel: "L" }],
		] as const)("throws a descriptive Error for data longer than 7089 characters (%s)", (_, options) => {
			const THROWN = getThrownError(() => encode(options));

			expect(THROWN?.constructor).toBe(Error);
			expect(THROWN?.message).toMatch(CONSUMER_INPUT_ERROR);
		});

		describe("lone surrogates", () => {
			it.each([
				["a lone high surrogate", "\uD800", 0],
				["a lone high surrogate at the end", "ab\uD800", 2],
				["a lone high surrogate between ASCII", "x\uDBFFy", 1],
				["a lone low surrogate", "a\uDC00b", 1],
				["a lone low surrogate at the start", "\uDFFFabc", 0],
				["a reversed pair", "\uDC00\uD800", 0],
				["a high surrogate followed by a valid pair", "\uD800𐀀", 0],
				["a lone low surrogate after a valid pair", "😀\uDFFF", 2],
				["a lone surrogate after digits", "123\uD800", 3],
				["a lone surrogate after alphanumeric text", "HELLO \uDC00", 6],
			])("throws a plain Error naming the index for %s", (_, data, index) => {
				const THROWN = getThrownError(() => encode({ data }));

				expect(THROWN?.constructor).toBe(Error);
				expect(THROWN?.message).toBe(`Data contains an invalid (lone surrogate) character at index ${index}`);
			});

			it("names only the first invalid character when several are present", () => {
				const THROWN = getThrownError(() => encode({ data: "ok😀\uDC00\uD800" }));

				expect(THROWN?.message).toBe("Data contains an invalid (lone surrogate) character at index 4");
			});

			it("rejects lone surrogates at every error correction level and with a BOM requested", () => {
				const MESSAGES = LEVELS.flatMap((level) =>
					[true, false].map(
						(shouldPrependUtf8Bom) =>
							getThrownError(() => encode({ data: "é\uD800", errorCorrectionLevel: level, shouldPrependUtf8Bom }))
								?.message,
					),
				);

				expect(new Set(MESSAGES)).toEqual(new Set(["Data contains an invalid (lone surrogate) character at index 1"]));
			});

			it.each([
				["one emoji", "😀"],
				["several emoji", "😀🎉👍🏽"],
				["emoji then ASCII", "😀 hello"],
				["the first and last astral code points", "\u{10000}\u{10FFFF}"],
			])("still encodes valid surrogate pairs (%s) in byte mode and round-trips them", async (_, data) => {
				const MATRIX = encode({ data });
				const DECODED = await decodeMatrix(MATRIX);

				expect(MATRIX.mode).toBe("byte");
				expect(DECODED.bytes).toEqual(UTF8_ENCODER.encode(data));
			});

			it("checks the length limit before the surrogates: 7090 characters with a lone surrogate report the length", () => {
				const THROWN = getThrownError(() => encode({ data: `\uD800${makeData("byte", 7089)}` }));

				expect(THROWN?.constructor).toBe(Error);
				expect(THROWN?.message).toMatch(CONSUMER_INPUT_ERROR);
				expect(THROWN?.message).not.toMatch(/lone surrogate/);
			});

			it("checks for empty and non-string data before the surrogates", () => {
				const EMPTY = getThrownError(() => encode({ data: "" }));
				const NON_STRING = getThrownError(() => encodeUnchecked({ data: ["\uD800"] }));

				expect(EMPTY?.constructor).toBe(Error);
				expect(EMPTY?.message).not.toMatch(/lone surrogate/);
				expect(NON_STRING?.constructor).toBe(Error);
				expect(NON_STRING?.message).toMatch(CONSUMER_INPUT_ERROR);
				expect(NON_STRING?.message).not.toMatch(/lone surrogate/);
			});
		});

		it("never silently upgrades an explicit typeNumber", () => {
			expect(() => encode({ data: makeData("byte", 15), errorCorrectionLevel: "M", typeNumber: 1 })).toThrow(
				'Data needs version 2 or higher at error correction level "M", but typeNumber is 1',
			);
		});
	});
});

describe("isFinderPatternModule", () => {
	function isInsideFinderSquare(row: number, column: number, size: number): boolean {
		const IS_TOP = row < 7;
		const IS_LEFT = column < 7;

		return (IS_TOP && IS_LEFT) || (IS_TOP && column >= size - 7) || (row >= size - 7 && IS_LEFT);
	}

	it.each([21, 25, 45, 177])("is true exactly inside the three 7x7 finder squares for size %i", (size) => {
		const MISMATCHES = Array.from({ length: size * size }, (_, index) => [
			Math.floor(index / size),
			index % size,
		]).filter(([row, column]) => isFinderPatternModule(row, column, size) !== isInsideFinderSquare(row, column, size));

		expect(MISMATCHES).toEqual([]);
	});

	it.each([
		[0, 0, true],
		[6, 6, true],
		[3, 3, true],
		[0, 14, true],
		[6, 20, true],
		[20, 0, true],
		[14, 6, true],
		[7, 7, false],
		[0, 7, false],
		[7, 0, false],
		[0, 13, false],
		[7, 20, false],
		[13, 0, false],
		[20, 7, false],
		[20, 20, false],
		[14, 14, false],
		[10, 10, false],
	] as const)("size 21: (%i, %i) -> %s", (row, column, expected) => {
		expect(isFinderPatternModule(row, column, 21)).toBe(expected);
	});

	it.each([0, 17, 20, 22, 23, 24, 181, 21.5, Number.NaN])("throws for invalid size %s", (size) => {
		expect(() => isFinderPatternModule(0, 0, size)).toThrow(Error);
	});

	it.each([
		[-1, 0],
		[0, -1],
		[21, 0],
		[0, 21],
		[21, 21],
	])("throws for coordinates (%s, %s) outside a size-21 symbol", (row, column) => {
		expect(() => isFinderPatternModule(row, column, 21)).toThrow(Error);
	});
});
