import type { ErrorCorrectionLevel } from "$lib/qrcode/types.js";

import { assertInvariant } from "$lib/qrcode/invariant.js";

// ─── Versions & levels ──────────────────────────────────────────────────────────

const MIN_VERSION = 1;
const MAX_VERSION = 40;

const ERROR_CORRECTION_LEVELS = ["L", "M", "Q", "H"] as const satisfies readonly ErrorCorrectionLevel[];

/** Two-bit error correction level indicator of the format information (ISO/IEC 18004 Table 12). */
const FORMAT_INFO_LEVEL_BITS = { L: 0b01, M: 0b00, Q: 0b11, H: 0b10 } as const;

// ─── Reed-Solomon block structure (ISO/IEC 18004 Table 9), indexed by version - 1 ──

const ERROR_CORRECTION_CODEWORDS_PER_BLOCK = {
	L: [
		7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26, 28, 30, 30, 30,
		30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30,
	],
	M: [
		10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28,
		28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28,
	],
	Q: [
		13, 22, 18, 26, 18, 24, 18, 22, 20, 24, 28, 26, 24, 20, 30, 24, 28, 28, 26, 30, 28, 30, 30, 30, 30, 28, 30, 30, 30,
		30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30,
	],
	H: [
		17, 28, 22, 16, 22, 28, 26, 26, 24, 28, 24, 28, 22, 24, 24, 30, 28, 28, 26, 28, 30, 24, 30, 30, 30, 30, 30, 30, 30,
		30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30,
	],
} as const;

const ERROR_CORRECTION_BLOCK_COUNTS = {
	L: [
		1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12, 12, 12, 13, 14, 15, 16, 17, 18, 19, 19,
		20, 21, 22, 24, 25,
	],
	M: [
		1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33,
		35, 37, 38, 40, 43, 45, 47, 49,
	],
	Q: [
		1, 1, 2, 2, 4, 4, 6, 6, 8, 8, 8, 10, 12, 16, 12, 17, 16, 18, 21, 20, 23, 23, 25, 27, 29, 34, 34, 35, 38, 40, 43, 45,
		48, 51, 53, 56, 59, 62, 65, 68,
	],
	H: [
		1, 1, 2, 4, 4, 4, 5, 6, 8, 8, 11, 11, 16, 16, 18, 16, 19, 21, 25, 25, 25, 34, 30, 32, 35, 37, 40, 42, 45, 48, 51,
		54, 57, 60, 63, 66, 70, 74, 77, 81,
	],
} as const;

// ─── Alignment patterns (ISO/IEC 18004 Annex E), indexed by version - 1 ──────────

const ALIGNMENT_PATTERN_POSITIONS = [
	[],
	[6, 18],
	[6, 22],
	[6, 26],
	[6, 30],
	[6, 34],
	[6, 22, 38],
	[6, 24, 42],
	[6, 26, 46],
	[6, 28, 50],
	[6, 30, 54],
	[6, 32, 58],
	[6, 34, 62],
	[6, 26, 46, 66],
	[6, 26, 48, 70],
	[6, 26, 50, 74],
	[6, 30, 54, 78],
	[6, 30, 56, 82],
	[6, 30, 58, 86],
	[6, 34, 62, 90],
	[6, 28, 50, 72, 94],
	[6, 26, 50, 74, 98],
	[6, 30, 54, 78, 102],
	[6, 28, 54, 80, 106],
	[6, 32, 58, 84, 110],
	[6, 30, 58, 86, 114],
	[6, 34, 62, 90, 118],
	[6, 26, 50, 74, 98, 122],
	[6, 30, 54, 78, 102, 126],
	[6, 26, 52, 78, 104, 130],
	[6, 30, 56, 82, 108, 134],
	[6, 34, 60, 86, 112, 138],
	[6, 30, 58, 86, 114, 142],
	[6, 34, 62, 90, 118, 146],
	[6, 30, 54, 78, 102, 126, 150],
	[6, 24, 50, 76, 102, 128, 154],
	[6, 28, 54, 80, 106, 132, 158],
	[6, 32, 58, 84, 110, 136, 162],
	[6, 26, 54, 82, 110, 138, 166],
	[6, 30, 58, 86, 114, 142, 170],
] as const;

// ─── Capacity ───────────────────────────────────────────────────────────────────

/**
 * Checks that `version` is an integer in 1..40.
 * @param version - Candidate QR Code version.
 * @returns Whether `version` is a valid version.
 */
function isValidVersion(version: number): boolean {
	return Number.isInteger(version) && version >= MIN_VERSION && version <= MAX_VERSION;
}

/**
 * Counts the modules available for codewords and remainder bits: the whole symbol minus finder patterns with
 * separators, timing patterns, alignment patterns, format information, the dark module and version information.
 * @param version - QR Code version (1–40).
 * @returns Number of data modules.
 */
function getRawDataModuleCount(version: number): number {
	assertInvariant(isValidVersion(version), `version ${version} is outside 1..40`);

	const ALIGNMENT_COUNT_PER_AXIS = version === 1 ? 0 : Math.floor(version / 7) + 2;
	const ALIGNMENT_MODULE_COUNT =
		ALIGNMENT_COUNT_PER_AXIS === 0 ? 0 : (25 * ALIGNMENT_COUNT_PER_AXIS - 10) * ALIGNMENT_COUNT_PER_AXIS - 55;
	const VERSION_INFO_MODULE_COUNT = version >= 7 ? 36 : 0;
	const RAW_MODULE_COUNT = (16 * version + 128) * version + 64 - ALIGNMENT_MODULE_COUNT - VERSION_INFO_MODULE_COUNT;

	assertInvariant(RAW_MODULE_COUNT >= 208 && RAW_MODULE_COUNT <= 29_648, "raw data module count out of range");

	return RAW_MODULE_COUNT;
}

/**
 * Counts all codewords (data + error correction) of a symbol.
 * @param version - QR Code version (1–40).
 * @returns Total number of 8-bit codewords.
 */
function getTotalCodewordCount(version: number): number {
	return Math.floor(getRawDataModuleCount(version) / 8);
}

/**
 * Counts the error correction codewords of a symbol and their split into blocks.
 * @param options - Version and error correction level.
 * @returns Block count and error correction codewords per block.
 */
function getErrorCorrectionLayout({
	errorCorrectionLevel,
	version,
}: {
	errorCorrectionLevel: ErrorCorrectionLevel;
	version: number;
}): { blockCount: number; codewordsPerBlock: number } {
	assertInvariant(isValidVersion(version), `version ${version} is outside 1..40`);

	const BLOCK_COUNT = ERROR_CORRECTION_BLOCK_COUNTS[errorCorrectionLevel][version - 1];
	const CODEWORDS_PER_BLOCK = ERROR_CORRECTION_CODEWORDS_PER_BLOCK[errorCorrectionLevel][version - 1];

	assertInvariant(BLOCK_COUNT >= 1 && CODEWORDS_PER_BLOCK >= 7, "error correction table entry is missing");

	return { blockCount: BLOCK_COUNT, codewordsPerBlock: CODEWORDS_PER_BLOCK };
}

/**
 * Counts the data codewords a symbol holds at an error correction level.
 * @param options - Version and error correction level.
 * @returns Number of 8-bit data codewords.
 */
function getDataCodewordCount(options: { errorCorrectionLevel: ErrorCorrectionLevel; version: number }): number {
	const { blockCount, codewordsPerBlock } = getErrorCorrectionLayout(options);
	const DATA_CODEWORD_COUNT = getTotalCodewordCount(options.version) - blockCount * codewordsPerBlock;

	assertInvariant(DATA_CODEWORD_COUNT >= 9, "data codeword count is below the version 1-H minimum");

	return DATA_CODEWORD_COUNT;
}

/**
 * Lists the alignment pattern center coordinates, used for both rows and columns.
 * @param version - QR Code version (1–40).
 * @returns Center coordinates in ascending order; empty for version 1.
 */
function getAlignmentPatternPositions(version: number): readonly number[] {
	assertInvariant(isValidVersion(version), `version ${version} is outside 1..40`);

	return ALIGNMENT_PATTERN_POSITIONS[version - 1];
}

export {
	ERROR_CORRECTION_LEVELS,
	FORMAT_INFO_LEVEL_BITS,
	getAlignmentPatternPositions,
	getDataCodewordCount,
	getErrorCorrectionLayout,
	getTotalCodewordCount,
	isValidVersion,
	MAX_VERSION,
	MIN_VERSION,
};
