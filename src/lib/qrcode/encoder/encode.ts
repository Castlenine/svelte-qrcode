/**
 * @fileoverview QR Code encoder (ISO/IEC 18004): mode selection, version resolution, Reed-Solomon error
 * correction, symbol layout and mask selection.
 *
 * Rewritten from QRCode for JavaScript — Copyright (c) 2009 Kazuhiko Arase
 * (https://kazuhikoarase.github.io/qrcode-generator/js/demo/), licensed under the MIT license
 * (http://www.opensource.org/licenses/mit-license.php).
 * The word "QR Code" is a registered trademark of DENSO WAVE INCORPORATED.
 */

import type { EncodingMode, ErrorCorrectionLevel, TypeNumber } from "$lib/qrcode/types.js";
import type { Segment } from "./segment.js";

import { assertInvariant } from "$lib/qrcode/invariant.js";

import {
	ERROR_CORRECTION_LEVELS,
	getDataCodewordCount,
	getErrorCorrectionLayout,
	getTotalCodewordCount,
	MAX_VERSION,
	MIN_VERSION,
} from "./tables.js";
import { appendBits, createSegment, getCharacterCountBitLength, MAX_DATA_LENGTH, MODE_INDICATORS } from "./segment.js";
import { buildSymbolModules, getSymbolSize, isFinderPatternModule } from "./matrix.js";
import { computeErrorCorrectionCodewords } from "./reed-solomon.js";

// ─── Types ──────────────────────────────────────────────────────────────────────

interface EncodeOptions {
	/** Text to encode; must not be empty. */
	data: string;
	errorCorrectionLevel: ErrorCorrectionLevel;
	/** Prepend a UTF-8 byte order mark in byte mode when `data` is not pure ASCII. */
	shouldPrependUtf8Bom: boolean;
	/** Version to use (1–40), or `0` for the smallest version that fits. */
	typeNumber: TypeNumber;
}

interface QrMatrix {
	errorCorrectionLevel: ErrorCorrectionLevel;
	/** Mask pattern applied to the data modules (0–7). */
	maskPattern: number;
	mode: EncodingMode;
	/** `size * size` modules, row-major (index = row * size + column): 1 = dark, 0 = light. */
	modules: Uint8Array;
	/** Side length in modules: `version * 4 + 17`. */
	size: number;
	/** Resolved QR Code version (1–40). */
	version: number;
}

// ─── Constants ──────────────────────────────────────────────────────────────────

const MAX_TYPE_NUMBER = 40;
const MODE_INDICATOR_BIT_LENGTH = 4;
const MAX_TERMINATOR_BIT_LENGTH = 4;
/** Alternating pad codewords filling the unused data capacity (ISO/IEC 18004 §7.4.10). */
const PAD_CODEWORDS = [0xec, 0x11] as const;
const HIGH_SURROGATE_RANGE = [0xd800, 0xdbff] as const;
const LOW_SURROGATE_RANGE = [0xdc00, 0xdfff] as const;

// ─── Input validation ───────────────────────────────────────────────────────────

/**
 * Narrows an untrusted value to an error correction level.
 * @param value - Candidate level.
 * @returns Whether `value` is "L", "M", "Q" or "H".
 */
function isErrorCorrectionLevel(value: unknown): value is ErrorCorrectionLevel {
	return ERROR_CORRECTION_LEVELS.some((level) => level === value);
}

/**
 * Narrows an untrusted value to a type number.
 * @param value - Candidate type number.
 * @returns Whether `value` is an integer from 0 to 40.
 */
function isTypeNumber(value: unknown): value is TypeNumber {
	return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= MAX_TYPE_NUMBER;
}

/**
 * Tells whether a UTF-16 code unit falls in an inclusive range.
 * @param codeUnit - Code unit, or `NaN` past the end of the string.
 * @param range - Inclusive bounds.
 * @returns Whether `codeUnit` lies within the bounds.
 */
function isCodeUnitInRange(codeUnit: number, range: readonly [number, number]): boolean {
	return codeUnit >= range[0] && codeUnit <= range[1];
}

/**
 * Finds the first UTF-16 code unit that is not half of a valid surrogate pair (a high surrogate directly
 * followed by a low surrogate). `TextEncoder` would silently replace such a unit with U+FFFD.
 * @param data - String of at most 7089 code units.
 * @returns Zero-based index of the first lone surrogate, or `-1` when `data` is well-formed.
 */
function findLoneSurrogateIndex(data: string): number {
	assertInvariant(data.length <= MAX_DATA_LENGTH, "surrogate scan needs data capped to the maximum length");

	for (let index = 0; index < data.length; index++) {
		const CODE_UNIT = data.charCodeAt(index);
		const IS_LONE_HIGH_SURROGATE =
			isCodeUnitInRange(CODE_UNIT, HIGH_SURROGATE_RANGE) &&
			!isCodeUnitInRange(data.charCodeAt(index + 1), LOW_SURROGATE_RANGE);
		const IS_LONE_LOW_SURROGATE =
			isCodeUnitInRange(CODE_UNIT, LOW_SURROGATE_RANGE) &&
			!isCodeUnitInRange(data.charCodeAt(index - 1), HIGH_SURROGATE_RANGE);

		if (IS_LONE_HIGH_SURROGATE || IS_LONE_LOW_SURROGATE) return index;
	}

	return -1;
}

/**
 * Rejects options that untyped consumers may pass at runtime.
 * @param options - Encoder options as received.
 * @throws {Error} When `data` is not a non-empty string of at most 7089 characters, `data` contains a lone
 * UTF-16 surrogate, `typeNumber` is not an integer from 0 to 40, or `errorCorrectionLevel` is not "L", "M",
 * "Q" or "H".
 */
function validateOptions(options: EncodeOptions): void {
	const DATA: unknown = options.data;
	const TYPE_NUMBER: unknown = options.typeNumber;
	const ERROR_CORRECTION_LEVEL: unknown = options.errorCorrectionLevel;

	if (typeof DATA !== "string") throw new Error(`Data must be a string, received ${typeof DATA}`);

	if (DATA.length === 0) throw new Error("Data is empty: provide at least one character to encode");

	if (DATA.length > MAX_DATA_LENGTH) {
		throw new Error(
			`Data is too long for a QR code: ${DATA.length} characters exceed the maximum of ${MAX_DATA_LENGTH}`,
		);
	}

	const LONE_SURROGATE_INDEX = findLoneSurrogateIndex(DATA);

	if (LONE_SURROGATE_INDEX !== -1) {
		throw new Error(`Data contains an invalid (lone surrogate) character at index ${LONE_SURROGATE_INDEX}`);
	}

	if (!isTypeNumber(TYPE_NUMBER)) {
		throw new Error(`Invalid typeNumber ${String(TYPE_NUMBER)}: expected an integer from 0 (auto) to 40`);
	}

	if (!isErrorCorrectionLevel(ERROR_CORRECTION_LEVEL)) {
		throw new Error(`Invalid errorCorrectionLevel "${String(ERROR_CORRECTION_LEVEL)}": expected "L", "M", "Q" or "H"`);
	}
}

// ─── Version resolution ─────────────────────────────────────────────────────────

/**
 * Counts the bits a segment needs at a version: mode indicator, character count indicator and data.
 * @param segment - Encoded segment.
 * @param version - QR Code version (1–40).
 * @returns Bit count, or `Infinity` when the character count overflows its indicator at that version.
 */
function getSegmentBitLength(segment: Segment, version: number): number {
	const CHARACTER_COUNT_BIT_LENGTH = getCharacterCountBitLength({ mode: segment.mode, version });

	if (segment.characterCount >= 2 ** CHARACTER_COUNT_BIT_LENGTH) return Number.POSITIVE_INFINITY;

	return MODE_INDICATOR_BIT_LENGTH + CHARACTER_COUNT_BIT_LENGTH + segment.dataBits.length;
}

/**
 * Finds the smallest version whose data capacity holds the segment.
 * @param segment - Encoded segment.
 * @param errorCorrectionLevel - Error correction level.
 * @returns The minimum version, or `undefined` when even version 40 is too small.
 */
function findMinimumVersion(segment: Segment, errorCorrectionLevel: ErrorCorrectionLevel): number | undefined {
	assertInvariant(segment.characterCount > 0, "segment must not be empty");

	for (let version = MIN_VERSION; version <= MAX_VERSION; version++) {
		const CAPACITY_BIT_LENGTH = getDataCodewordCount({ errorCorrectionLevel, version }) * 8;

		if (getSegmentBitLength(segment, version) <= CAPACITY_BIT_LENGTH) return version;
	}

	return undefined;
}

/**
 * Resolves the version to encode with: the minimum fitting version in auto mode, else the requested one.
 * @param options - Segment, error correction level and requested type number.
 * @returns The version (1–40).
 * @throws {Error} When the data does not fit version 40, or does not fit the explicitly requested version.
 */
function resolveVersion({
	errorCorrectionLevel,
	segment,
	typeNumber,
}: {
	errorCorrectionLevel: ErrorCorrectionLevel;
	segment: Segment;
	typeNumber: TypeNumber;
}): number {
	const MINIMUM_VERSION = findMinimumVersion(segment, errorCorrectionLevel);

	if (MINIMUM_VERSION == null) {
		const NEEDED_BIT_LENGTH = getSegmentBitLength(segment, MAX_VERSION);
		const CAPACITY_BIT_LENGTH = getDataCodewordCount({ errorCorrectionLevel, version: MAX_VERSION }) * 8;

		throw new Error(
			`Data is too long for a QR code at error correction level "${errorCorrectionLevel}": it needs ` +
				`${NEEDED_BIT_LENGTH} bits in ${segment.mode} mode, but version 40 holds ${CAPACITY_BIT_LENGTH} bits`,
		);
	}

	if (typeNumber === 0) return MINIMUM_VERSION;

	if (MINIMUM_VERSION > typeNumber) {
		throw new Error(
			`Data needs version ${MINIMUM_VERSION} or higher at error correction level "${errorCorrectionLevel}", ` +
				`but typeNumber is ${typeNumber}`,
		);
	}

	return typeNumber;
}

// ─── Codewords ──────────────────────────────────────────────────────────────────

/**
 * Builds the data codewords: mode indicator, character count, data, terminator, bit padding, pad codewords.
 * @param options - Segment, error correction level and version (the segment must fit).
 * @returns Exactly the data codeword count of the version and level.
 */
function createDataCodewords({
	errorCorrectionLevel,
	segment,
	version,
}: {
	errorCorrectionLevel: ErrorCorrectionLevel;
	segment: Segment;
	version: number;
}): Uint8Array {
	const DATA_CODEWORD_COUNT = getDataCodewordCount({ errorCorrectionLevel, version });
	const CAPACITY_BIT_LENGTH = DATA_CODEWORD_COUNT * 8;
	const HEADER_BITS: number[] = [];

	appendBits(HEADER_BITS, MODE_INDICATORS[segment.mode], MODE_INDICATOR_BIT_LENGTH);
	appendBits(HEADER_BITS, segment.characterCount, getCharacterCountBitLength({ mode: segment.mode, version }));

	const BITS = HEADER_BITS.concat(segment.dataBits);

	assertInvariant(BITS.length <= CAPACITY_BIT_LENGTH, "segment does not fit the resolved version");

	appendBits(BITS, 0, Math.min(MAX_TERMINATOR_BIT_LENGTH, CAPACITY_BIT_LENGTH - BITS.length));
	appendBits(BITS, 0, (8 - (BITS.length % 8)) % 8);

	const CODEWORDS = new Uint8Array(DATA_CODEWORD_COUNT);
	const USED_CODEWORD_COUNT = BITS.length / 8;

	for (let bitIndex = 0; bitIndex < BITS.length; bitIndex++) {
		CODEWORDS[bitIndex >>> 3] |= BITS[bitIndex] << (7 - (bitIndex & 7));
	}

	for (let codewordIndex = USED_CODEWORD_COUNT; codewordIndex < DATA_CODEWORD_COUNT; codewordIndex++) {
		CODEWORDS[codewordIndex] = PAD_CODEWORDS[(codewordIndex - USED_CODEWORD_COUNT) % 2];
	}

	assertInvariant(Number.isInteger(USED_CODEWORD_COUNT), "bit stream must end on a codeword boundary");

	return CODEWORDS;
}

/**
 * Splits the data codewords into blocks, appends each block's Reed-Solomon codewords, and interleaves them:
 * data codeword n of every block, then error correction codeword n of every block.
 * @param options - Data codewords, error correction level and version.
 * @returns The final codeword sequence of the symbol.
 */
function interleaveCodewords({
	dataCodewords,
	errorCorrectionLevel,
	version,
}: {
	dataCodewords: Uint8Array;
	errorCorrectionLevel: ErrorCorrectionLevel;
	version: number;
}): Uint8Array {
	const { blockCount, codewordsPerBlock } = getErrorCorrectionLayout({ errorCorrectionLevel, version });
	const TOTAL_CODEWORD_COUNT = getTotalCodewordCount(version);
	const SHORT_BLOCK_COUNT = blockCount - (TOTAL_CODEWORD_COUNT % blockCount);
	const SHORT_BLOCK_DATA_LENGTH = Math.floor(TOTAL_CODEWORD_COUNT / blockCount) - codewordsPerBlock;
	const DATA_BLOCKS = Array.from({ length: blockCount }, (_, blockIndex) => {
		const START = blockIndex * SHORT_BLOCK_DATA_LENGTH + Math.max(0, blockIndex - SHORT_BLOCK_COUNT);
		const LENGTH = SHORT_BLOCK_DATA_LENGTH + (blockIndex >= SHORT_BLOCK_COUNT ? 1 : 0);

		return dataCodewords.subarray(START, START + LENGTH);
	});

	const ERROR_CORRECTION_BLOCKS = DATA_BLOCKS.map((block) =>
		computeErrorCorrectionCodewords({ dataCodewords: block, degree: codewordsPerBlock }),
	);
	const RESULT = new Uint8Array(TOTAL_CODEWORD_COUNT);
	let offset = 0;

	assertInvariant(
		DATA_BLOCKS.reduce((total, block) => total + block.length, 0) === dataCodewords.length,
		"data blocks must cover every data codeword exactly once",
	);

	for (let index = 0; index <= SHORT_BLOCK_DATA_LENGTH; index++) {
		for (const BLOCK of DATA_BLOCKS) {
			if (index < BLOCK.length) RESULT[offset++] = BLOCK[index];
		}
	}

	for (let index = 0; index < codewordsPerBlock; index++) {
		for (const BLOCK of ERROR_CORRECTION_BLOCKS) {
			RESULT[offset++] = BLOCK[index];
		}
	}

	assertInvariant(offset === TOTAL_CODEWORD_COUNT, "interleaving must fill every codeword");

	return RESULT;
}

// ─── Entry point ────────────────────────────────────────────────────────────────

/**
 * Encodes a string as a QR Code symbol. Picks the densest single mode for the whole string (numeric,
 * alphanumeric, else UTF-8 byte) and the mask with the lowest ISO/IEC 18004 penalty.
 * @param options - Data, type number, error correction level and BOM flag.
 * @returns The module matrix with its version, size, level, mode and mask.
 * @throws {Error} When `data` is empty or not a string, `data` contains a lone UTF-16 surrogate (the message
 * names its zero-based index), `typeNumber` or `errorCorrectionLevel` is invalid, the data does not fit
 * version 40 at the level, or the data does not fit the requested `typeNumber`.
 */
function encodeQrCode(options: EncodeOptions): QrMatrix {
	validateOptions(options);

	const { data, errorCorrectionLevel, typeNumber } = options;
	const SEGMENT = createSegment({ data, shouldPrependUtf8Bom: options.shouldPrependUtf8Bom === true });
	const VERSION = resolveVersion({ errorCorrectionLevel, segment: SEGMENT, typeNumber });
	const DATA_CODEWORDS = createDataCodewords({ errorCorrectionLevel, segment: SEGMENT, version: VERSION });
	const CODEWORDS = interleaveCodewords({ dataCodewords: DATA_CODEWORDS, errorCorrectionLevel, version: VERSION });
	const { maskPattern, modules } = buildSymbolModules({ codewords: CODEWORDS, errorCorrectionLevel, version: VERSION });
	const SIZE = getSymbolSize(VERSION);

	assertInvariant(modules.length === SIZE * SIZE, "module count must equal size * size");

	return { errorCorrectionLevel, maskPattern, mode: SEGMENT.mode, modules, size: SIZE, version: VERSION };
}

export type { EncodeOptions, QrMatrix };

export { encodeQrCode, isFinderPatternModule };
