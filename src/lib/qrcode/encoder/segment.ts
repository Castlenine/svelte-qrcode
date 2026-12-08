import type { EncodingMode } from "$lib/qrcode/types.js";

import { assertInvariant } from "$lib/qrcode/invariant.js";

import { isValidVersion } from "./tables.js";

// ─── Modes ──────────────────────────────────────────────────────────────────────

interface Segment {
	/** Characters (numeric, alphanumeric) or bytes (byte mode, BOM included) written in the character count indicator. */
	characterCount: number;
	/** Bits of the encoded characters, one 0/1 entry per bit, without mode indicator or character count. */
	dataBits: readonly number[];
	mode: EncodingMode;
}

/** Most characters any symbol holds: version 40-L in numeric mode (ISO/IEC 18004 Table 7). */
const MAX_DATA_LENGTH = 7089;

const ALPHANUMERIC_CHARSET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:";
const NUMERIC_PATTERN = /^[0-9]+$/;
const ALPHANUMERIC_PATTERN = /^[0-9A-Z $%*+\-./:]+$/;

/** Four-bit mode indicators (ISO/IEC 18004 Table 2). */
const MODE_INDICATORS = { numeric: 0b0001, alphanumeric: 0b0010, byte: 0b0100 } as const;

/** Character count indicator lengths for versions 1–9, 10–26 and 27–40 (ISO/IEC 18004 Table 3). */
const CHARACTER_COUNT_BIT_LENGTHS = {
	numeric: [10, 12, 14],
	alphanumeric: [9, 11, 13],
	byte: [8, 16, 16],
} as const;

const UTF8_BOM = [0xef, 0xbb, 0xbf] as const;
const UTF8_ENCODER = new TextEncoder();

/**
 * Picks the densest single mode able to encode the whole string.
 * @param data - Non-empty string to encode.
 * @returns `numeric` when every character is 0–9, `alphanumeric` when every character is in the QR Code
 * 45-character set, else `byte`.
 */
function detectEncodingMode(data: string): EncodingMode {
	assertInvariant(data.length > 0, "mode detection needs non-empty data");

	if (NUMERIC_PATTERN.test(data)) return "numeric";

	if (ALPHANUMERIC_PATTERN.test(data)) return "alphanumeric";

	return "byte";
}

/**
 * Gives the character count indicator length of a mode at a version.
 * @param options - Encoding mode and QR Code version (1–40).
 * @returns Indicator length in bits.
 */
function getCharacterCountBitLength({ mode, version }: { mode: EncodingMode; version: number }): number {
	assertInvariant(isValidVersion(version), `version ${version} is outside 1..40`);

	if (version <= 9) return CHARACTER_COUNT_BIT_LENGTHS[mode][0];

	if (version <= 26) return CHARACTER_COUNT_BIT_LENGTHS[mode][1];

	return CHARACTER_COUNT_BIT_LENGTHS[mode][2];
}

// ─── Bit buffer ─────────────────────────────────────────────────────────────────

/**
 * Appends the lowest `bitLength` bits of `value` to `bits`, most significant bit first.
 * @param bits - Bit buffer to extend.
 * @param value - Unsigned integer to write.
 * @param bitLength - Number of bits to write (0–31).
 */
function appendBits(bits: number[], value: number, bitLength: number): void {
	assertInvariant(Number.isInteger(bitLength) && bitLength >= 0 && bitLength <= 31, "bit length is outside 0..31");
	assertInvariant(Number.isInteger(value) && value >= 0 && value >>> bitLength === 0, "value does not fit its bits");

	for (let bitIndex = bitLength - 1; bitIndex >= 0; bitIndex--) {
		bits.push((value >>> bitIndex) & 1);
	}
}

// ─── Segment encoding ───────────────────────────────────────────────────────────

/**
 * Encodes digits three at a time into 10 bits (7 bits for a trailing pair, 4 for a trailing digit).
 * @param data - Digits only.
 * @returns Data bits.
 */
function encodeNumeric(data: string): number[] {
	const BITS: number[] = [];

	for (let index = 0; index < data.length; index += 3) {
		const DIGITS = data.slice(index, index + 3);

		appendBits(BITS, Number.parseInt(DIGITS, 10), DIGITS.length * 3 + 1);
	}

	return BITS;
}

/**
 * Encodes alphanumeric characters two at a time into 11 bits (6 bits for a trailing character).
 * @param data - Characters of the 45-character QR Code set only.
 * @returns Data bits.
 */
function encodeAlphanumeric(data: string): number[] {
	const BITS: number[] = [];

	for (let index = 0; index + 1 < data.length; index += 2) {
		const FIRST_VALUE = ALPHANUMERIC_CHARSET.indexOf(data.charAt(index));
		const SECOND_VALUE = ALPHANUMERIC_CHARSET.indexOf(data.charAt(index + 1));

		assertInvariant(FIRST_VALUE >= 0 && SECOND_VALUE >= 0, "character is outside the alphanumeric set");

		appendBits(BITS, FIRST_VALUE * 45 + SECOND_VALUE, 11);
	}

	if (data.length % 2 === 1) {
		const LAST_VALUE = ALPHANUMERIC_CHARSET.indexOf(data.charAt(data.length - 1));

		assertInvariant(LAST_VALUE >= 0, "character is outside the alphanumeric set");

		appendBits(BITS, LAST_VALUE, 6);
	}

	return BITS;
}

/**
 * Encodes the UTF-8 bytes of `data`, optionally behind a UTF-8 byte order mark.
 * @param options - String to encode and whether to prepend a BOM when it is not pure ASCII.
 * @returns Data bits and byte count.
 */
function encodeByte({ data, shouldPrependUtf8Bom }: { data: string; shouldPrependUtf8Bom: boolean }): {
	byteCount: number;
	dataBits: number[];
} {
	const UTF8_BYTES = UTF8_ENCODER.encode(data);

	assertInvariant(UTF8_BYTES.length >= data.length, "UTF-8 never uses fewer bytes than UTF-16 code units");

	const IS_ASCII = UTF8_BYTES.every((byte) => byte < 0x80);
	const BYTES = shouldPrependUtf8Bom && !IS_ASCII ? [...UTF8_BOM, ...UTF8_BYTES] : [...UTF8_BYTES];
	const BITS: number[] = [];

	for (const BYTE of BYTES) {
		appendBits(BITS, BYTE, 8);
	}

	return { byteCount: BYTES.length, dataBits: BITS };
}

/**
 * Encodes a string as a single segment in the densest mode that covers all of it.
 * @param options - String to encode (1 to 7089 UTF-16 code units) and whether byte mode prepends a UTF-8
 * BOM when the string is not pure ASCII.
 * @returns The encoded segment.
 */
function createSegment({ data, shouldPrependUtf8Bom }: { data: string; shouldPrependUtf8Bom: boolean }): Segment {
	assertInvariant(data.length > 0 && data.length <= MAX_DATA_LENGTH, `data length is outside 1..${MAX_DATA_LENGTH}`);

	const MODE = detectEncodingMode(data);

	switch (MODE) {
		case "numeric": {
			return { characterCount: data.length, dataBits: encodeNumeric(data), mode: MODE };
		}

		case "alphanumeric": {
			return { characterCount: data.length, dataBits: encodeAlphanumeric(data), mode: MODE };
		}

		case "byte": {
			const { byteCount, dataBits } = encodeByte({ data, shouldPrependUtf8Bom });

			return { characterCount: byteCount, dataBits, mode: MODE };
		}

		default: {
			const UNHANDLED_MODE: never = MODE;

			throw new Error(`svelte-qrcode invariant violated: unhandled encoding mode ${String(UNHANDLED_MODE)}`);
		}
	}
}

export type { Segment };

export { appendBits, createSegment, getCharacterCountBitLength, MAX_DATA_LENGTH, MODE_INDICATORS };
