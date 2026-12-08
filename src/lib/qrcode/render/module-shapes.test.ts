import type { Frame } from "./path.js";
import type { ModulesShape } from "#lib/qrcode/types.js";
import type { QrMatrix } from "#lib/qrcode/encoder/encode.js";
import type { Raster } from "#test-helpers/render-svg.js";
import type { RenderOptions } from "./svg.js";

import { beforeAll, describe, expect, it } from "vitest";

import { MODULES_SHAPES } from "#lib/qrcode/types.js";
import { encodeQrCode } from "#lib/qrcode/encoder/encode.js";

import {
	ensureResvg,
	getModule,
	getRgb,
	isDarkPixel,
	isFinderCell,
	makeMatrix,
	makeOptions,
	rasterize,
} from "#test-helpers/render-svg.js";
import { getBoxDarkCoverage, getDarkCoverage } from "#test-helpers/raster-geometry.js";

import { MODULE_SHAPE_BUILDERS } from "./module-shapes.js";
import { renderQrCodeSvg } from "./svg.js";

// ─── Fixtures ─────────────────────────────────────────────────────────────────

// R5: dark share of an isolated module's cell, before and after the 90% gap scaling (0.55 × 0.9² ≈ 0.45)
const MINIMUM_GLYPH_COVERAGE = 0.55;
const MINIMUM_GAPPED_GLYPH_COVERAGE = 0.45;
const MINIMUM_DIAMOND_COVERAGE = 0.6;
const DIAMOND_FLAT_WIDTH_IN_MODULES = 0.2;

// One module cell drawn at 100 px/unit, 10 px inside a 120 px canvas
const GLYPH_PIXELS = 100;
const GLYPH_MARGIN = 10;
const GLYPH_FRAME: Frame = {
	isMirroredX: false,
	isMirroredY: false,
	originX: GLYPH_MARGIN,
	originY: GLYPH_MARGIN,
	span: 1,
	unitHeight: GLYPH_PIXELS,
	unitWidth: GLYPH_PIXELS,
};

const CONNECTED_SHAPES = [
	"rounded",
	"extra-rounded",
	"classy",
	"classy-rounded",
	"connected-circle",
	"horizontal-bars",
	"vertical-bars",
	"sharp",
] as const;

const MATRIX = encodeQrCode({
	data: "svelte-qrcode render",
	errorCorrectionLevel: "M",
	shouldPrependUtf8Bom: false,
	typeNumber: 2,
});

const RED = { color: "#ff0000", type: "solid" } as const;

// ─── Helpers ──────────────────────────────────────────────────────────────────

interface Grid {
	/** Cell height in px. */
	cellHeight: number;
	/** Cell width in px. */
	cellWidth: number;
	paddingInModules: number;
}

function renderRaster(matrix: QrMatrix, overrides: Partial<RenderOptions>): Raster {
	const OPTIONS = makeOptions(matrix, overrides);

	return rasterize(renderQrCodeSvg(OPTIONS).svg, OPTIONS.width);
}

/** Dark/light state of every pixel of a cell, row-major; `inset` px are skipped on each side. */
function getCellPixels(raster: Raster, grid: Grid, row: number, column: number, inset = 0): boolean[] {
	const LEFT = (grid.paddingInModules + column) * grid.cellWidth;
	const TOP = (grid.paddingInModules + row) * grid.cellHeight;
	const XS = Array.from({ length: grid.cellWidth - 2 * inset }, (_, offset) => LEFT + inset + offset);
	const YS = Array.from({ length: grid.cellHeight - 2 * inset }, (_, offset) => TOP + inset + offset);

	return YS.flatMap((y) => XS.map((x) => isDarkPixel(raster, x, y)));
}

function isCellCenterDark(raster: Raster, grid: Grid, row: number, column: number): boolean {
	return isDarkPixel(
		raster,
		(grid.paddingInModules + column + 0.5) * grid.cellWidth,
		(grid.paddingInModules + row + 0.5) * grid.cellHeight,
	);
}

function countDifferences(first: readonly boolean[], second: readonly boolean[]): number {
	return first.filter((isDark, index) => isDark !== second[index]).length;
}

/** Bounding box (in px, relative to the cell) of the dark pixels of a cell. */
function getDarkBounds(
	pixels: readonly boolean[],
	cellSize: number,
): { bottom: number; left: number; right: number; top: number } {
	const DARK = pixels.flatMap((isDark, index) =>
		isDark ? [{ x: index % cellSize, y: Math.floor(index / cellSize) }] : [],
	);

	return {
		bottom: Math.max(...DARK.map((point) => point.y)) + 1,
		left: Math.min(...DARK.map((point) => point.x)),
		right: Math.max(...DARK.map((point) => point.x)) + 1,
		top: Math.min(...DARK.map((point) => point.y)),
	};
}

function getAllCells(size: number): { column: number; row: number }[] {
	return Array.from({ length: size * size }, (_, index) => ({ column: index % size, row: Math.floor(index / size) }));
}

function makeCellSet(cells: readonly (readonly [number, number])[]): (row: number, column: number) => boolean {
	const KEYS = new Set(cells.map(([row, column]) => `${row},${column}`));

	return (row, column) => KEYS.has(`${row},${column}`);
}

/** A lone module glyph (no dark neighbor) drawn by its builder in a 100 px cell, 10 px inside a 120 px canvas. */
function renderLoneGlyph(modulesShape: ModulesShape): Raster {
	const CANVAS = GLYPH_PIXELS + 2 * GLYPH_MARGIN;
	const PATH = MODULE_SHAPE_BUILDERS[modulesShape]({
		column: 10,
		frame: GLYPH_FRAME,
		hasBridges: false,
		neighbors: 0,
		row: 10,
	});

	return rasterize(
		`<svg xmlns="http://www.w3.org/2000/svg" width="${CANVAS}" height="${CANVAS}" viewBox="0 0 ${CANVAS} ${CANVAS}"><path d="${PATH}" fill="#000000"/></svg>`,
		CANVAS,
	);
}

/** Runs of dark (≥ 50% covered) pixels along one pixel line of the glyph cell, as [start, end) offsets in the cell. */
function getDarkSpans(raster: Raster, line: { axis: "column" | "row"; offset: number }): [number, number][] {
	return Array.from({ length: GLYPH_PIXELS }, (_, index) => index).reduce<[number, number][]>((spans, index) => {
		const X = GLYPH_MARGIN + (line.axis === "row" ? index : line.offset);
		const Y = GLYPH_MARGIN + (line.axis === "row" ? line.offset : index);

		if (getDarkCoverage(raster, X, Y) < 0.5) return spans;

		const LAST = spans.at(-1);

		if (LAST?.[1] === index) {
			LAST[1] = index + 1;

			return spans;
		}

		return [...spans, [index, index + 1]];
	}, []);
}

// ─── Tests ────────────────────────────────────────────────────────────────────

beforeAll(async () => {
	await ensureResvg();
});

describe("renderQrCodeSvg module layer", () => {
	describe.each([false, true])("hasGappedModules %s", (hasGappedModules) => {
		// 25 modules + 2 × 2 padding = 29 modules of 10 px
		const GRID: Grid = { cellHeight: 10, cellWidth: 10, paddingInModules: 2 };

		it.each(MODULES_SHAPES)("%s: draws every dark non-finder module and no light module", (modulesShape) => {
			const RASTER = renderRaster(MATRIX, {
				hasGappedModules,
				height: 290,
				modulesShape,
				paddingInModules: 2,
				width: 290,
			});

			const WRONG_CELLS = getAllCells(MATRIX.size)
				.filter(({ column, row }) => !isFinderCell(MATRIX.size, row, column))
				.filter(({ column, row }) => {
					if (getModule(MATRIX, row, column) === 1) return !isCellCenterDark(RASTER, GRID, row, column);

					// A light cell must stay light everywhere but its 1 px anti-aliasing border
					return getCellPixels(RASTER, GRID, row, column, 1).some(Boolean);
				});

			expect(WRONG_CELLS).toEqual([]);
		});
	});

	it.each(MODULES_SHAPES)("%s: draws no module inside the three finder patterns", (modulesShape) => {
		// Every non-finder module dark and red; anchors stay black
		const FULL = makeMatrix(21, () => true);
		const GRID: Grid = { cellHeight: 10, cellWidth: 10, paddingInModules: 1 };
		const RASTER = renderRaster(FULL, { height: 230, modulesFill: RED, modulesShape, width: 230 });
		const RED_FINDER_CELLS = getAllCells(21)
			.filter(({ column, row }) => isFinderCell(21, row, column))
			.filter(({ column, row }) => {
				const LEFT = (GRID.paddingInModules + column) * GRID.cellWidth;
				const TOP = (GRID.paddingInModules + row) * GRID.cellHeight;

				return Array.from({ length: 64 }, (_, index) => ({
					x: LEFT + 1 + (index % 8),
					y: TOP + 1 + Math.floor(index / 8),
				})).some(({ x, y }) => {
					const { blue, green, red } = getRgb(RASTER, x, y);

					return red > 150 && green < 100 && blue < 100;
				});
			});

		expect(RED_FINDER_CELLS).toEqual([]);
	});

	describe("module size", () => {
		it.each([
			["square 290 × 290, padding 2", 290, 290, 2],
			["non-square 300 × 150, padding 0", 300, 150, 0],
			["non-square 150 × 330, padding 3", 150, 330, 3],
		] as const)(
			"%s: cell (row, column) is width / (size + 2·padding) by height / (size + 2·padding)",
			(_, width, height, paddingInModules) => {
				const RASTER = renderRaster(MATRIX, { height, paddingInModules, width });
				const MODULE_COUNT = MATRIX.size + 2 * paddingInModules;
				const GRID: Grid = { cellHeight: height / MODULE_COUNT, cellWidth: width / MODULE_COUNT, paddingInModules };
				const WRONG_CELLS = getAllCells(MATRIX.size).filter(
					({ column, row }) => isCellCenterDark(RASTER, GRID, row, column) !== (getModule(MATRIX, row, column) === 1),
				);

				expect(RASTER.width).toBe(width);
				expect(RASTER.height).toBe(height);
				expect(WRONG_CELLS).toEqual([]);
			},
		);
	});

	describe("glyph bounds", () => {
		// Version 1, 40 px per module, no padding
		const GRID: Grid = { cellHeight: 40, cellWidth: 40, paddingInModules: 0 };

		it.each(MODULES_SHAPES)("%s: a lone module and a 3×3 block stay inside their cells", (modulesShape) => {
			const LONE = renderRaster(makeMatrix(21, makeCellSet([[10, 10]])), {
				height: 840,
				modulesShape,
				paddingInModules: 0,
				width: 840,
			});

			const BLOCK = renderRaster(
				makeMatrix(21, (row, column) => row >= 9 && row <= 11 && column >= 9 && column <= 11),
				{ height: 840, modulesShape, paddingInModules: 0, width: 840 },
			);
			// Cells around the drawn ones, rows/columns 7..13
			const AROUND = getAllCells(21).filter(({ column, row }) => row >= 7 && row <= 13 && column >= 7 && column <= 13);

			const LONE_LEAKS = AROUND.filter(({ column, row }) => !(row === 10 && column === 10)).filter(({ column, row }) =>
				getCellPixels(LONE, GRID, row, column, 1).some(Boolean),
			);
			const BLOCK_LEAKS = AROUND.filter(({ column, row }) => row < 9 || row > 11 || column < 9 || column > 11).filter(
				({ column, row }) => getCellPixels(BLOCK, GRID, row, column, 1).some(Boolean),
			);

			expect(LONE_LEAKS).toEqual([]);
			expect(BLOCK_LEAKS).toEqual([]);
		});
	});

	describe("neighbors", () => {
		const GRID: Grid = { cellHeight: 40, cellWidth: 40, paddingInModules: 0 };
		const OPTIONS = { height: 840, paddingInModules: 0, width: 840 } as const;

		describe("rounded", () => {
			// Corner pixels of a 40 px cell, and pixels in the middle of each side
			function getCorners(raster: Raster, row: number, column: number): Record<string, boolean> {
				const LEFT = column * 40;
				const TOP = row * 40;

				return {
					bottomLeft: isDarkPixel(raster, LEFT, TOP + 39),
					bottomRight: isDarkPixel(raster, LEFT + 39, TOP + 39),
					topLeft: isDarkPixel(raster, LEFT, TOP),
					topRight: isDarkPixel(raster, LEFT + 39, TOP),
				};
			}

			function renderRounded(cells: readonly (readonly [number, number])[]): Raster {
				return renderRaster(makeMatrix(21, makeCellSet(cells)), { ...OPTIONS, modulesShape: "rounded" });
			}

			it("rounds all four corners of a lone module and keeps its center dark", () => {
				const RASTER = renderRounded([[10, 10]]);

				expect(getCorners(RASTER, 10, 10)).toEqual({
					bottomLeft: false,
					bottomRight: false,
					topLeft: false,
					topRight: false,
				});

				expect(isCellCenterDark(RASTER, GRID, 10, 10)).toBe(true);
			});

			it("keeps square the corners on the side of a right neighbor", () => {
				const RASTER = renderRounded([
					[10, 10],
					[10, 11],
				]);

				expect(getCorners(RASTER, 10, 10)).toEqual({
					bottomLeft: false,
					bottomRight: true,
					topLeft: false,
					topRight: true,
				});

				expect(getCorners(RASTER, 10, 11)).toEqual({
					bottomLeft: true,
					bottomRight: false,
					topLeft: true,
					topRight: false,
				});
			});

			it("rounds only the corner whose two sides both have no dark neighbor (top and right neighbors)", () => {
				const RASTER = renderRounded([
					[9, 10],
					[10, 10],
					[10, 11],
				]);

				expect(getCorners(RASTER, 10, 10)).toEqual({
					bottomLeft: false,
					bottomRight: true,
					topLeft: true,
					topRight: true,
				});
			});

			it("ignores diagonal neighbors", () => {
				const RASTER = renderRounded([
					[10, 10],
					[11, 11],
				]);

				expect(getCorners(RASTER, 10, 10)).toEqual({
					bottomLeft: false,
					bottomRight: false,
					topLeft: false,
					topRight: false,
				});
			});

			it("treats an adjacent finder module as light", () => {
				// (3, 7) touches the dark outer ring of the top-left finder at (3, 6)
				const RASTER = renderRounded([[3, 7]]);

				expect(getCorners(RASTER, 3, 7)).toEqual({
					bottomLeft: false,
					bottomRight: false,
					topLeft: false,
					topRight: false,
				});
			});
		});

		describe.each(CONNECTED_SHAPES)("%s", (modulesShape) => {
			function renderCell(cells: readonly (readonly [number, number])[], row: number, column: number): boolean[] {
				const RASTER = renderRaster(makeMatrix(21, makeCellSet(cells)), { ...OPTIONS, modulesShape });

				return getCellPixels(RASTER, GRID, row, column);
			}

			const LONE = (): boolean[] => renderCell([[10, 10]], 10, 10);

			it("changes the glyph when the 4 orthogonal neighbors are dark", () => {
				const WITH_NEIGHBORS = renderCell(
					[
						[9, 10],
						[10, 9],
						[10, 10],
						[10, 11],
						[11, 10],
					],
					10,
					10,
				);

				expect(countDifferences(LONE(), WITH_NEIGHBORS)).toBeGreaterThan(16);
			});

			it("keeps the glyph when only the 4 diagonal neighbors are dark", () => {
				const WITH_DIAGONALS = renderCell(
					[
						[9, 9],
						[9, 11],
						[10, 10],
						[11, 9],
						[11, 11],
					],
					10,
					10,
				);

				expect(countDifferences(LONE(), WITH_DIAGONALS)).toBeLessThanOrEqual(4);
			});

			it("draws a module next to a finder pattern like a lone module", () => {
				// (3, 7): its left neighbor (3, 6) is the dark finder ring, its other neighbors are light
				const NEXT_TO_FINDER = renderCell([[3, 7]], 3, 7);

				expect(countDifferences(LONE(), NEXT_TO_FINDER)).toBeLessThanOrEqual(4);
			});
		});
	});

	describe("gapped modules", () => {
		// Version 1, 50 px per module, no padding
		const CELL_SIZE = 50;
		const GRID: Grid = { cellHeight: CELL_SIZE, cellWidth: CELL_SIZE, paddingInModules: 0 };

		function getLoneBounds(modulesShape: ModulesShape, hasGappedModules: boolean): ReturnType<typeof getDarkBounds> {
			const RASTER = renderRaster(makeMatrix(21, makeCellSet([[10, 10]])), {
				hasGappedModules,
				height: 21 * CELL_SIZE,
				modulesShape,
				paddingInModules: 0,
				width: 21 * CELL_SIZE,
			});

			return getDarkBounds(getCellPixels(RASTER, GRID, 10, 10), CELL_SIZE);
		}

		it.each(MODULES_SHAPES)("%s: the glyph is scaled to 90%% around the cell center", (modulesShape) => {
			const FULL = getLoneBounds(modulesShape, false);
			const GAPPED = getLoneBounds(modulesShape, true);
			const CENTER = CELL_SIZE / 2;

			// Each edge moves 10% of its distance to the cell center, within 1.5 px of anti-aliasing
			expect(Math.abs(GAPPED.left - (CENTER + (FULL.left - CENTER) * 0.9))).toBeLessThanOrEqual(1.5);
			expect(Math.abs(GAPPED.right - (CENTER + (FULL.right - CENTER) * 0.9))).toBeLessThanOrEqual(1.5);
			expect(Math.abs(GAPPED.top - (CENTER + (FULL.top - CENTER) * 0.9))).toBeLessThanOrEqual(1.5);
			expect(Math.abs(GAPPED.bottom - (CENTER + (FULL.bottom - CENTER) * 0.9))).toBeLessThanOrEqual(1.5);
		});

		it("leaves a visible gap between two adjacent square modules", () => {
			const RENDER_OPTIONS = {
				height: 21 * CELL_SIZE,
				modulesShape: "square",
				paddingInModules: 0,
				width: 21 * CELL_SIZE,
			} as const;
			const MATRIX_PAIR = makeMatrix(
				21,
				makeCellSet([
					[10, 10],
					[10, 11],
				]),
			);
			const GAPPED = renderRaster(MATRIX_PAIR, { ...RENDER_OPTIONS, hasGappedModules: true });
			const JOINED = renderRaster(MATRIX_PAIR, { ...RENDER_OPTIONS, hasGappedModules: false });
			// The shared edge is at x = 11 × 50 = 550 px, row 10 center at y = 525 px
			const BOUNDARY_X = 11 * CELL_SIZE;

			expect(isDarkPixel(GAPPED, BOUNDARY_X, 525)).toBe(false);
			expect(isDarkPixel(GAPPED, BOUNDARY_X - 1, 525)).toBe(false);
			expect(isDarkPixel(JOINED, BOUNDARY_X, 525)).toBe(true);
			expect(isDarkPixel(JOINED, BOUNDARY_X - 1, 525)).toBe(true);
		});
	});

	describe("diamond", () => {
		it.each([
			["top", "row", 0],
			["bottom", "row", GLYPH_PIXELS - 1],
			["left", "column", 0],
			["right", "column", GLYPH_PIXELS - 1],
		] as const)("reaches the middle of the %s side with a flat tip 0.2 module wide", (_, axis, offset) => {
			const SPANS = getDarkSpans(renderLoneGlyph("diamond"), { axis, offset });
			const FLAT_WIDTH = DIAMOND_FLAT_WIDTH_IN_MODULES * GLYPH_PIXELS;

			// One centered dark stretch on the cell edge line: [40, 60) px of 100
			expect(SPANS).toHaveLength(1);
			expect(Math.abs(SPANS[0][1] - SPANS[0][0] - FLAT_WIDTH), JSON.stringify(SPANS)).toBeLessThanOrEqual(2);
			expect(Math.abs((SPANS[0][0] + SPANS[0][1]) / 2 - GLYPH_PIXELS / 2), JSON.stringify(SPANS)).toBeLessThanOrEqual(
				1,
			);
		});

		it("stays inside its cell", () => {
			const RASTER = renderLoneGlyph("diamond");
			const OUTSIDE = Array.from({ length: RASTER.width * RASTER.height }, (_, index) => ({
				x: index % RASTER.width,
				y: Math.floor(index / RASTER.width),
			}))
				.filter(
					({ x, y }) =>
						x < GLYPH_MARGIN ||
						y < GLYPH_MARGIN ||
						x >= GLYPH_MARGIN + GLYPH_PIXELS ||
						y >= GLYPH_MARGIN + GLYPH_PIXELS,
				)
				.filter(({ x, y }) => getDarkCoverage(RASTER, x, y) > 0.1);

			expect(OUTSIDE).toEqual([]);
		});

		it("covers at least 60% of its cell", () => {
			const COVERAGE = getBoxDarkCoverage(renderLoneGlyph("diamond"), {
				height: GLYPH_PIXELS,
				left: GLYPH_MARGIN,
				top: GLYPH_MARGIN,
				width: GLYPH_PIXELS,
			});

			expect(COVERAGE).toBeGreaterThanOrEqual(MINIMUM_DIAMOND_COVERAGE);
		});
	});

	describe("R5: an isolated module darkens enough of its cell", () => {
		// Version 1, 40 px per module, no padding: the lone module (10, 10) spans [400, 440) px on both axes
		const CELL_SIZE = 40;

		MODULES_SHAPES.flatMap((modulesShape) => [
			{ hasGappedModules: false, minimum: MINIMUM_GLYPH_COVERAGE, modulesShape },
			{ hasGappedModules: true, minimum: MINIMUM_GAPPED_GLYPH_COVERAGE, modulesShape },
		]).forEach(({ hasGappedModules, minimum, modulesShape }) => {
			it(`${modulesShape} (hasGappedModules ${hasGappedModules}): dark coverage ≥ ${minimum} of the cell`, () => {
				const RASTER = renderRaster(makeMatrix(21, makeCellSet([[10, 10]])), {
					hasGappedModules,
					height: 21 * CELL_SIZE,
					modulesShape,
					paddingInModules: 0,
					width: 21 * CELL_SIZE,
				});

				const COVERAGE = getBoxDarkCoverage(RASTER, {
					height: CELL_SIZE,
					left: 10 * CELL_SIZE,
					top: 10 * CELL_SIZE,
					width: CELL_SIZE,
				});

				expect(COVERAGE).toBeGreaterThanOrEqual(minimum);
			});
		});
	});
});
