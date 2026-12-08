import type { ErrorCorrectionLevel } from "#lib/qrcode/types.js";

import { assertInvariant } from "#lib/qrcode/invariant.js";

import {
	FORMAT_INFO_LEVEL_BITS,
	getAlignmentPatternPositions,
	getTotalCodewordCount,
	isValidVersion,
} from "./tables.js";

// ─── Grid ───────────────────────────────────────────────────────────────────────

/** Row-major module grid (index = row * size + column) with a parallel map of function pattern modules. */
interface ModuleGrid {
	/** 1 where the module belongs to a function pattern or reserved area (never masked, never data). */
	isFunctionModule: Uint8Array;
	/** 1 = dark, 0 = light. */
	modules: Uint8Array;
	size: number;
}

const MASK_PATTERN_COUNT = 8;
const FINDER_PATTERN_SIZE = 7;
const MIN_SIZE = 21;
const MAX_SIZE = 177;

/** BCH(15,5) generator and XOR mask of the format information (ISO/IEC 18004 §7.9.1). */
const FORMAT_INFO_GENERATOR = 0x537;
const FORMAT_INFO_MASK = 0x5412;
/** BCH(18,6) generator of the version information (ISO/IEC 18004 §7.10). */
const VERSION_INFO_GENERATOR = 0x1f25;

/** Penalty weights N1–N4 (ISO/IEC 18004 §7.8.3.1, Table 11). */
const PENALTY_RUN = 3;
const PENALTY_BLOCK = 3;
const PENALTY_FINDER_LIKE = 40;
const PENALTY_BALANCE = 10;
const FINDER_LIKE_PATTERN = [1, 0, 1, 1, 1, 0, 1] as const;
const FINDER_LIKE_LIGHT_AREA = 4;

/**
 * Gives the side length of a symbol in modules.
 * @param version - QR Code version (1–40).
 * @returns `version * 4 + 17`.
 */
function getSymbolSize(version: number): number {
	assertInvariant(isValidVersion(version), `version ${version} is outside 1..40`);

	return version * 4 + 17;
}

/**
 * Tells whether a module lies inside one of the three 7×7 finder patterns (separators excluded).
 * @param row - Module row (0 = top).
 * @param column - Module column (0 = left).
 * @param size - Symbol side length in modules (21–177).
 * @returns Whether the module belongs to a finder pattern.
 * @throws {Error} When `size` is not a valid symbol size or the module is outside the symbol.
 */
function isFinderPatternModule(row: number, column: number, size: number): boolean {
	const IS_VALID_SIZE = Number.isInteger(size) && size >= MIN_SIZE && size <= MAX_SIZE && (size - MIN_SIZE) % 4 === 0;

	assertInvariant(IS_VALID_SIZE, `size ${size} is not a QR Code symbol size`);
	assertInvariant(row >= 0 && row < size && column >= 0 && column < size, `module (${row}, ${column}) is outside`);

	const IS_TOP = row < FINDER_PATTERN_SIZE;
	const IS_LEFT = column < FINDER_PATTERN_SIZE;

	return (
		(IS_TOP && IS_LEFT) ||
		(IS_TOP && column >= size - FINDER_PATTERN_SIZE) ||
		(IS_LEFT && row >= size - FINDER_PATTERN_SIZE)
	);
}

/**
 * Sets a module and marks it as part of a function pattern.
 * @param grid - Grid to draw on.
 * @param row - Module row.
 * @param column - Module column.
 * @param isDark - Whether the module is dark.
 */
function setFunctionModule(grid: ModuleGrid, row: number, column: number, isDark: boolean): void {
	const INDEX = row * grid.size + column;

	grid.modules[INDEX] = isDark ? 1 : 0;
	grid.isFunctionModule[INDEX] = 1;
}

// ─── Function patterns ──────────────────────────────────────────────────────────

/**
 * Draws a finder pattern with its separator, clipped to the symbol.
 * @param grid - Grid to draw on.
 * @param centerRow - Row of the pattern center.
 * @param centerColumn - Column of the pattern center.
 */
function drawFinderPattern(grid: ModuleGrid, centerRow: number, centerColumn: number): void {
	for (let rowOffset = -4; rowOffset <= 4; rowOffset++) {
		for (let columnOffset = -4; columnOffset <= 4; columnOffset++) {
			const ROW = centerRow + rowOffset;
			const COLUMN = centerColumn + columnOffset;
			const IS_INSIDE = ROW >= 0 && ROW < grid.size && COLUMN >= 0 && COLUMN < grid.size;
			const RING = Math.max(Math.abs(rowOffset), Math.abs(columnOffset));

			if (IS_INSIDE) setFunctionModule(grid, ROW, COLUMN, RING !== 2 && RING !== 4);
		}
	}
}

/**
 * Draws every alignment pattern except the three that would overlap the finder patterns.
 * @param grid - Grid to draw on.
 * @param version - QR Code version (1–40).
 */
function drawAlignmentPatterns(grid: ModuleGrid, version: number): void {
	const POSITIONS = getAlignmentPatternPositions(version);
	const LAST_INDEX = POSITIONS.length - 1;

	POSITIONS.forEach((centerRow, rowIndex) => {
		POSITIONS.forEach((centerColumn, columnIndex) => {
			const IS_FIRST_ROW = rowIndex === 0;
			const IS_FIRST_COLUMN = columnIndex === 0;
			const IS_FINDER_CORNER =
				(IS_FIRST_ROW && IS_FIRST_COLUMN) ||
				(IS_FIRST_ROW && columnIndex === LAST_INDEX) ||
				(rowIndex === LAST_INDEX && IS_FIRST_COLUMN);

			if (IS_FINDER_CORNER) return;

			assertInvariant(
				!isFinderPatternModule(centerRow, centerColumn, grid.size),
				"alignment pattern overlaps a finder pattern",
			);

			for (let rowOffset = -2; rowOffset <= 2; rowOffset++) {
				for (let columnOffset = -2; columnOffset <= 2; columnOffset++) {
					const RING = Math.max(Math.abs(rowOffset), Math.abs(columnOffset));

					setFunctionModule(grid, centerRow + rowOffset, centerColumn + columnOffset, RING !== 1);
				}
			}
		});
	});
}

/**
 * Lists the 15 format information positions of both copies (ISO/IEC 18004 Figure 25), bit 0 = least significant.
 * @param size - Symbol side length in modules.
 * @returns One entry per format module.
 */
function listFormatInfoModules(size: number): { bitIndex: number; column: number; row: number }[] {
	const POSITIONS: { bitIndex: number; column: number; row: number }[] = [];

	for (let bitIndex = 0; bitIndex < 15; bitIndex++) {
		// First copy, around the top-left finder pattern
		if (bitIndex < 6) POSITIONS.push({ bitIndex, column: 8, row: bitIndex });
		else if (bitIndex < 8) POSITIONS.push({ bitIndex, column: 8, row: bitIndex + 1 });
		else if (bitIndex === 8) POSITIONS.push({ bitIndex, column: 7, row: 8 });
		else POSITIONS.push({ bitIndex, column: 14 - bitIndex, row: 8 });

		// Second copy, split between the top-right and bottom-left finder patterns
		if (bitIndex < 8) POSITIONS.push({ bitIndex, column: size - 1 - bitIndex, row: 8 });
		else POSITIONS.push({ bitIndex, column: 8, row: size - 15 + bitIndex });
	}

	assertInvariant(POSITIONS.length === 30, "format information has two copies of 15 bits");

	return POSITIONS;
}

/**
 * Computes the 15-bit format information: level and mask, BCH(15,5) code, XOR mask.
 * @param errorCorrectionLevel - Error correction level.
 * @param maskPattern - Mask pattern (0–7).
 * @returns Format information bits.
 */
function computeFormatInfoBits(errorCorrectionLevel: ErrorCorrectionLevel, maskPattern: number): number {
	assertInvariant(
		Number.isInteger(maskPattern) && maskPattern >= 0 && maskPattern < MASK_PATTERN_COUNT,
		"mask is outside 0..7",
	);

	const DATA = (FORMAT_INFO_LEVEL_BITS[errorCorrectionLevel] << 3) | maskPattern;
	let remainder = DATA;

	for (let step = 0; step < 10; step++) {
		remainder = (remainder << 1) ^ ((remainder >>> 9) * FORMAT_INFO_GENERATOR);
	}

	const BITS = ((DATA << 10) | remainder) ^ FORMAT_INFO_MASK;

	assertInvariant(BITS >>> 15 === 0, "format information exceeds 15 bits");

	return BITS;
}

/**
 * Reserves both format information areas and draws the dark module next to the bottom-left finder pattern.
 * @param grid - Grid to draw on.
 */
function reserveFormatInfo(grid: ModuleGrid): void {
	for (const POSITION of listFormatInfoModules(grid.size)) {
		setFunctionModule(grid, POSITION.row, POSITION.column, false);
	}

	setFunctionModule(grid, grid.size - 8, 8, true);
}

/**
 * Draws both copies of the 18-bit version information (versions 7 and above only).
 * @param grid - Grid to draw on.
 * @param version - QR Code version (1–40).
 */
function drawVersionInfo(grid: ModuleGrid, version: number): void {
	if (version < 7) return;

	let remainder = version;

	for (let step = 0; step < 12; step++) {
		remainder = (remainder << 1) ^ ((remainder >>> 11) * VERSION_INFO_GENERATOR);
	}

	const BITS = (version << 12) | remainder;

	assertInvariant(BITS >>> 18 === 0 && BITS >>> 12 === version, "version information is malformed");

	for (let bitIndex = 0; bitIndex < 18; bitIndex++) {
		const IS_DARK = ((BITS >>> bitIndex) & 1) === 1;
		const NEAR_EDGE_OFFSET = grid.size - 11 + (bitIndex % 3);
		const ALONG_EDGE_OFFSET = Math.floor(bitIndex / 3);

		setFunctionModule(grid, ALONG_EDGE_OFFSET, NEAR_EDGE_OFFSET, IS_DARK);
		setFunctionModule(grid, NEAR_EDGE_OFFSET, ALONG_EDGE_OFFSET, IS_DARK);
	}
}

/**
 * Creates a grid holding every function pattern and reserved area of a version.
 * @param version - QR Code version (1–40).
 * @returns The grid; data modules are all light.
 */
function createFunctionPatternGrid(version: number): ModuleGrid {
	const SIZE = getSymbolSize(version);
	const GRID: ModuleGrid = {
		isFunctionModule: new Uint8Array(SIZE * SIZE),
		modules: new Uint8Array(SIZE * SIZE),
		size: SIZE,
	};

	for (let index = 0; index < SIZE; index++) {
		setFunctionModule(GRID, 6, index, index % 2 === 0);
		setFunctionModule(GRID, index, 6, index % 2 === 0);
	}

	drawFinderPattern(GRID, 3, 3);
	drawFinderPattern(GRID, 3, SIZE - 4);
	drawFinderPattern(GRID, SIZE - 4, 3);
	drawAlignmentPatterns(GRID, version);
	reserveFormatInfo(GRID);
	drawVersionInfo(GRID, version);

	assertInvariant(GRID.modules[(SIZE - 8) * SIZE + 8] === 1, "dark module must be set");

	return GRID;
}

// ─── Data placement & masking ───────────────────────────────────────────────────

/**
 * Places codeword bits in the two-column zigzag order, skipping function modules and the vertical timing
 * pattern. Remainder modules stay light.
 * @param grid - Grid holding the function patterns; its data modules are written.
 * @param codewords - Interleaved data and error correction codewords.
 */
function placeCodewords(grid: ModuleGrid, codewords: Uint8Array): void {
	const { size } = grid;
	const TOTAL_BIT_COUNT = codewords.length * 8;
	let bitIndex = 0;

	for (let pairStart = size - 1; pairStart >= 2; pairStart -= 2) {
		const RIGHT_COLUMN = pairStart <= 6 ? pairStart - 1 : pairStart;
		const IS_UPWARD = ((size - 1 - pairStart) / 2) % 2 === 0;

		for (let step = 0; step < size; step++) {
			const ROW = IS_UPWARD ? size - 1 - step : step;

			for (let columnOffset = 0; columnOffset < 2; columnOffset++) {
				const INDEX = ROW * size + RIGHT_COLUMN - columnOffset;

				if (grid.isFunctionModule[INDEX] === 1 || bitIndex >= TOTAL_BIT_COUNT) continue;

				grid.modules[INDEX] = (codewords[bitIndex >>> 3] >>> (7 - (bitIndex & 7))) & 1;
				bitIndex++;
			}
		}
	}

	assertInvariant(bitIndex === TOTAL_BIT_COUNT, "not every codeword bit found a data module");
}

/**
 * Evaluates a mask condition (ISO/IEC 18004 Table 10); a true condition inverts the data module.
 * @param maskPattern - Mask pattern (0–7).
 * @param row - Module row (i).
 * @param column - Module column (j).
 * @returns Whether the module is inverted.
 */
function isMaskedModule(maskPattern: number, row: number, column: number): boolean {
	switch (maskPattern) {
		case 0:
			return (row + column) % 2 === 0;

		case 1:
			return row % 2 === 0;

		case 2:
			return column % 3 === 0;

		case 3:
			return (row + column) % 3 === 0;

		case 4:
			return (Math.floor(row / 2) + Math.floor(column / 3)) % 2 === 0;

		case 5:
			return ((row * column) % 2) + ((row * column) % 3) === 0;

		case 6:
			return (((row * column) % 2) + ((row * column) % 3)) % 2 === 0;

		case 7:
			return (((row + column) % 2) + ((row * column) % 3)) % 2 === 0;

		default:
			throw new Error(`svelte-qrcode invariant violated: mask pattern ${maskPattern} is outside 0..7`);
	}
}

/**
 * Builds a candidate symbol: masks the data modules and writes the matching format information.
 * @param options - Grid with placed data, mask pattern and error correction level.
 * @returns A new module array; the grid is left untouched.
 */
function createMaskedModules({
	errorCorrectionLevel,
	grid,
	maskPattern,
}: {
	errorCorrectionLevel: ErrorCorrectionLevel;
	grid: ModuleGrid;
	maskPattern: number;
}): Uint8Array {
	const { size } = grid;
	const MODULES = grid.modules.slice();
	const FORMAT_INFO_BITS = computeFormatInfoBits(errorCorrectionLevel, maskPattern);

	for (let row = 0; row < size; row++) {
		for (let column = 0; column < size; column++) {
			const INDEX = row * size + column;

			if (grid.isFunctionModule[INDEX] === 0 && isMaskedModule(maskPattern, row, column)) MODULES[INDEX] ^= 1;
		}
	}

	for (const POSITION of listFormatInfoModules(size)) {
		MODULES[POSITION.row * size + POSITION.column] = (FORMAT_INFO_BITS >>> POSITION.bitIndex) & 1;
	}

	assertInvariant(MODULES.length === size * size, "masked symbol has the wrong module count");

	return MODULES;
}

// ─── Penalty (ISO/IEC 18004 §7.8.3) ─────────────────────────────────────────────

/**
 * Copies one row or one column out of the symbol.
 * @param options - Symbol modules, side length, line index and orientation.
 * @returns The line's modules in reading order.
 */
function readLine({
	isColumn,
	lineIndex,
	modules,
	size,
}: {
	isColumn: boolean;
	lineIndex: number;
	modules: Uint8Array;
	size: number;
}): Uint8Array {
	const LINE = new Uint8Array(size);

	for (let position = 0; position < size; position++) {
		LINE[position] = isColumn ? modules[position * size + lineIndex] : modules[lineIndex * size + position];
	}

	return LINE;
}

/**
 * N1: every run of five or more same-colored modules scores 3 plus 1 per module beyond five.
 * @param line - One row or column.
 * @returns The line's run penalty.
 */
function computeRunPenalty(line: Uint8Array): number {
	let penalty = 0;
	let runLength = 1;

	for (let position = 1; position <= line.length; position++) {
		if (position < line.length && line[position] === line[position - 1]) {
			runLength++;
			continue;
		}

		if (runLength >= 5) penalty += PENALTY_RUN + runLength - 5;

		runLength = 1;
	}

	return penalty;
}

/**
 * Tells whether a range of a line is light; modules outside the line count as light (quiet zone).
 * @param line - One row or column.
 * @param start - First position of the range (may be negative).
 * @returns Whether the four modules from `start` are light.
 */
function isLightArea(line: Uint8Array, start: number): boolean {
	for (let position = start; position < start + FINDER_LIKE_LIGHT_AREA; position++) {
		if (position >= 0 && position < line.length && line[position] === 1) return false;
	}

	return true;
}

/**
 * N3: every 1:1:3:1:1 dark:light:dark:light:dark pattern with four light modules before or after scores 40,
 * once per light side.
 * @param line - One row or column.
 * @returns The line's finder-like penalty.
 */
function computeFinderLikePenalty(line: Uint8Array): number {
	let penalty = 0;

	for (let start = 0; start + FINDER_LIKE_PATTERN.length <= line.length; start++) {
		const IS_PATTERN = FINDER_LIKE_PATTERN.every((expected, offset) => line[start + offset] === expected);

		if (!IS_PATTERN) continue;

		if (isLightArea(line, start - FINDER_LIKE_LIGHT_AREA)) penalty += PENALTY_FINDER_LIKE;

		if (isLightArea(line, start + FINDER_LIKE_PATTERN.length)) penalty += PENALTY_FINDER_LIKE;
	}

	return penalty;
}

/**
 * N2: every 2×2 block of same-colored modules scores 3 (overlapping blocks each count).
 * @param modules - Symbol modules.
 * @param size - Symbol side length.
 * @returns The block penalty.
 */
function computeBlockPenalty(modules: Uint8Array, size: number): number {
	let penalty = 0;

	for (let row = 0; row < size - 1; row++) {
		for (let column = 0; column < size - 1; column++) {
			const INDEX = row * size + column;
			const COLOR = modules[INDEX];
			const IS_UNIFORM =
				modules[INDEX + 1] === COLOR && modules[INDEX + size] === COLOR && modules[INDEX + size + 1] === COLOR;

			if (IS_UNIFORM) penalty += PENALTY_BLOCK;
		}
	}

	return penalty;
}

/**
 * N4: 10 points per full 5% the dark-module share deviates from 50%.
 * @param modules - Symbol modules.
 * @returns The balance penalty.
 */
function computeBalancePenalty(modules: Uint8Array): number {
	const DARK_COUNT = modules.reduce((count, moduleValue) => count + moduleValue, 0);
	const DEVIATION_STEPS = Math.floor(Math.abs(DARK_COUNT * 20 - modules.length * 10) / modules.length);

	assertInvariant(DEVIATION_STEPS >= 0 && DEVIATION_STEPS <= 10, "dark share deviation is outside 0..50%");

	return DEVIATION_STEPS * PENALTY_BALANCE;
}

/**
 * Scores a candidate symbol with the penalty rules N1–N4; lower is better.
 * @param modules - Masked symbol modules, format information included.
 * @param size - Symbol side length.
 * @returns The total penalty.
 */
function computePenaltyScore(modules: Uint8Array, size: number): number {
	assertInvariant(modules.length === size * size, "module count does not match the symbol size");

	let penalty = computeBlockPenalty(modules, size) + computeBalancePenalty(modules);

	for (let lineIndex = 0; lineIndex < size; lineIndex++) {
		const ROW = readLine({ isColumn: false, lineIndex, modules, size });
		const COLUMN = readLine({ isColumn: true, lineIndex, modules, size });

		penalty += computeRunPenalty(ROW) + computeFinderLikePenalty(ROW);
		penalty += computeRunPenalty(COLUMN) + computeFinderLikePenalty(COLUMN);
	}

	assertInvariant(Number.isFinite(penalty) && penalty >= 0, "penalty must be a non-negative number");

	return penalty;
}

// ─── Symbol ─────────────────────────────────────────────────────────────────────

/**
 * Lays out a complete symbol: function patterns, codewords, and the mask with the lowest penalty (the lowest
 * mask number wins a tie).
 * @param options - Interleaved codewords, error correction level and version.
 * @returns The final modules and the chosen mask pattern.
 */
function buildSymbolModules({
	codewords,
	errorCorrectionLevel,
	version,
}: {
	codewords: Uint8Array;
	errorCorrectionLevel: ErrorCorrectionLevel;
	version: number;
}): { maskPattern: number; modules: Uint8Array } {
	assertInvariant(codewords.length === getTotalCodewordCount(version), "codeword count does not match the version");

	const GRID = createFunctionPatternGrid(version);
	let bestMaskPattern = -1;
	let bestModules: Uint8Array | undefined;
	let lowestPenalty = Number.POSITIVE_INFINITY;

	placeCodewords(GRID, codewords);

	for (let maskPattern = 0; maskPattern < MASK_PATTERN_COUNT; maskPattern++) {
		const CANDIDATE = createMaskedModules({ errorCorrectionLevel, grid: GRID, maskPattern });
		const PENALTY = computePenaltyScore(CANDIDATE, GRID.size);

		if (PENALTY < lowestPenalty) {
			bestMaskPattern = maskPattern;
			bestModules = CANDIDATE;
			lowestPenalty = PENALTY;
		}
	}

	assertInvariant(bestModules != null && bestMaskPattern >= 0, "no mask pattern was selected");

	return { maskPattern: bestMaskPattern, modules: bestModules };
}

export { buildSymbolModules, getSymbolSize, isFinderPatternModule };
