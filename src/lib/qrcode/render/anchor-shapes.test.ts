import type { AnchorPosition, AnchorsInnerShape, AnchorsOuterShape } from "$lib/qrcode/types.js";
import type { Frame } from "./path.js";
import type { RadialRun } from "$test-helpers/raster-geometry.js";
import type { Raster } from "$test-helpers/render-svg.js";

import { beforeAll, describe, expect, it } from "vitest";

import { ANCHOR_POSITIONS, ANCHORS_INNER_SHAPES, ANCHORS_OUTER_SHAPES } from "$lib/qrcode/types.js";
import { encodeQrCode } from "$lib/qrcode/encoder/encode.js";

import {
	ensureResvg,
	FINDER_SIZE_IN_MODULES,
	getFinderOrigin,
	getRgb,
	getRuns,
	isDarkPixel,
	makeAnchorsFills,
	makeMatrix,
	makeOptions,
	rasterize,
} from "$test-helpers/render-svg.js";
import { getBlueCoverage, getDarkCoverage, getRadialRuns, getRedCoverage } from "$test-helpers/raster-geometry.js";

import { getAnchorShapeWarnings, getInnerShapeBuilder } from "./anchor-shapes.js";
import { renderQrCodeSvg } from "./svg.js";

// ─── Fixtures ─────────────────────────────────────────────────────────────────

const PIXELS_PER_MODULE = 10;
const PADDING_IN_MODULES = 2;
const SIZE = 21;
const WIDTH = (SIZE + 2 * PADDING_IN_MODULES) * PIXELS_PER_MODULE;

const FINDER_RATIO = [1, 1, 3, 1, 1] as const;

const TIGHT_OUTER_SHAPES: readonly AnchorsOuterShape[] = ["tilted"];
const TIGHT_INNER_SHAPES: readonly AnchorsInnerShape[] = ["clover", "vertical-pills", "horizontal-pills"];

const RED = { color: "#ff0000", type: "solid" } as const;
const BLUE = { color: "#0000ff", type: "solid" } as const;

const ENCODED = encodeQrCode({
	data: "ANCHORS",
	errorCorrectionLevel: "L",
	shouldPrependUtf8Bom: false,
	typeNumber: 1,
});

// Finder patterns only: anything drawn outside them comes from the anchors
const EMPTY = makeMatrix(SIZE, () => false);

const CIRCLE_FRAME_WARNING =
	'anchorsOuterShape "circle" only scans reliably with anchorsInnerShape "circle": the QR code may not scan. Use anchorsInnerShape "circle" or another anchorsOuterShape.';

// Fine raster for geometry measurements: 25 modules × 40 px = 1000 px
const GEOMETRY_PIXELS_PER_MODULE = 40;
const GEOMETRY_WIDTH = (SIZE + 2 * PADDING_IN_MODULES) * GEOMETRY_PIXELS_PER_MODULE;
const GEOMETRY_TOLERANCE_IN_MODULES = 0.05;
// From the anchor center past its corner (3.5 · √2 ≈ 4.95), still inside the padding
const RAY_LENGTH_IN_MODULES = 5.3;
const SIXTEEN_ANGLES = Array.from({ length: 16 }, (_, index) => index * 22.5);
const AXIS_ANGLES = [0, 90, 180, 270] as const;
const DIAGONAL_ANGLES = [45, 135, 225, 315] as const;

const CIRCLE_FRAME_HOLE_RADIUS = 2.7;
const CIRCLE_FRAME_OUTER_RADIUS = 3.5;
const CIRCLE_CORE_RADIUS = 1.5;
// The rounded-disc core reaches about 1.62 modules from the center along the diagonals (a true circle: 1.5)
const ROUNDED_DISC_DIAGONAL_REACH = 1.62;
const MINIMUM_CORE_TO_FRAME_GAP = 1;
const MINIMUM_FRAME_DIAGONAL_RUN = 0.7;
const MINIMUM_CORE_DIAGONAL_LENGTH = 3;
// Each full diagonal through the anchor center, as its two opposite half-rays
const FULL_DIAGONALS = [
	[45, 225],
	[135, 315],
] as const;

const NON_CIRCLE_OUTER_SHAPES = ANCHORS_OUTER_SHAPES.filter((shape) => shape !== "circle");
const NON_CIRCLE_INNER_SHAPES = ANCHORS_INNER_SHAPES.filter((shape) => shape !== "circle");
// Frames with rounded corners (R2: corner radius ≤ 2.5)
const ROUNDED_OUTER_SHAPES: readonly AnchorsOuterShape[] = [
	"rounded",
	"extra-rounded",
	"circle",
	"squircle",
	"leaf",
	"leaf-inverted",
	"single-rounded-corner",
];

// The anchor's local 7×7 square drawn at 40 px/unit from the SVG origin
const LOCAL_FRAME: Frame = {
	isMirroredX: false,
	isMirroredY: false,
	originX: 0,
	originY: 0,
	span: FINDER_SIZE_IN_MODULES,
	unitHeight: GEOMETRY_PIXELS_PER_MODULE,
	unitWidth: GEOMETRY_PIXELS_PER_MODULE,
};

const GEOMETRY_RASTERS = new Map<string, Raster>();

// ─── Helpers ──────────────────────────────────────────────────────────────────

function renderAnchors(
	matrix: typeof EMPTY,
	anchorsOuterShape: AnchorsOuterShape,
	anchorsInnerShape: AnchorsInnerShape,
): Raster {
	const OPTIONS = makeOptions(matrix, {
		anchorsFills: makeAnchorsFills({ inner: BLUE, outer: RED }),
		anchorsInnerShape,
		anchorsOuterShape,
		height: WIDTH,
		paddingInModules: PADDING_IN_MODULES,
		width: WIDTH,
	});

	return rasterize(renderQrCodeSvg(OPTIONS).svg, WIDTH);
}

/**
 * Run lengths, in modules, along the anchor's center row or column: from one module before the 7×7 pattern to one
 * module after it (separator or quiet zone, both light).
 */
function getCenterLineRuns(raster: Raster, position: AnchorPosition, axis: "column" | "row"): number[] {
	const [ORIGIN_ROW, ORIGIN_COLUMN] = getFinderOrigin(SIZE, position);
	const START = ((axis === "row" ? ORIGIN_COLUMN : ORIGIN_ROW) + PADDING_IN_MODULES - 1) * PIXELS_PER_MODULE;
	const CENTER = ((axis === "row" ? ORIGIN_ROW : ORIGIN_COLUMN) + PADDING_IN_MODULES + 3.5) * PIXELS_PER_MODULE;
	const SAMPLES = Array.from({ length: (FINDER_SIZE_IN_MODULES + 2) * PIXELS_PER_MODULE }, (_, offset) =>
		axis === "row" ? isDarkPixel(raster, START + offset, CENTER) : isDarkPixel(raster, CENTER, START + offset),
	);
	const RUNS = getRuns(SAMPLES);

	// Light, then the five finder runs, then light
	expect(RUNS.map((run) => run.isDark)).toEqual([false, true, false, true, false, true, false]);

	return RUNS.slice(1, 6).map((run) => run.length / PIXELS_PER_MODULE);
}

function expectFinderRatio(raster: Raster, toleranceInModules: number): void {
	ANCHOR_POSITIONS.forEach((position) => {
		(["row", "column"] as const).forEach((axis) => {
			const RUNS = getCenterLineRuns(raster, position, axis);

			RUNS.forEach((length, index) => {
				expect(
					Math.abs(length - FINDER_RATIO[index]),
					`${position} ${axis} run ${index}: ${RUNS.join(" / ")}`,
				).toBeLessThanOrEqual(toleranceInModules);
			});
		});
	});
}

function isInsideBox(x: number, y: number, box: { size: number; x: number; y: number }): boolean {
	const MARGIN = 1;

	return x >= box.x - MARGIN && x < box.x + box.size + MARGIN && y >= box.y - MARGIN && y < box.y + box.size + MARGIN;
}

/** Pixels of the given color that fall outside every allowed box (offset in modules, size in modules). */
function getStrayPixels(
	raster: Raster,
	isColor: (x: number, y: number) => boolean,
	offset: number,
	size: number,
): string[] {
	const BOXES = ANCHOR_POSITIONS.map((position) => {
		const [ORIGIN_ROW, ORIGIN_COLUMN] = getFinderOrigin(SIZE, position);

		return {
			size: size * PIXELS_PER_MODULE,
			x: (ORIGIN_COLUMN + PADDING_IN_MODULES + offset) * PIXELS_PER_MODULE,
			y: (ORIGIN_ROW + PADDING_IN_MODULES + offset) * PIXELS_PER_MODULE,
		};
	});

	return Array.from({ length: raster.width * raster.height }, (_, index) => ({
		x: index % raster.width,
		y: Math.floor(index / raster.width),
	}))
		.filter(({ x, y }) => isColor(x, y) && !BOXES.some((box) => isInsideBox(x + 0.5, y + 0.5, box)))
		.map(({ x, y }) => `${x},${y}`);
}

function isReddish(raster: Raster): (x: number, y: number) => boolean {
	return (x, y) => {
		const { blue, green, red } = getRgb(raster, x, y);

		return red - green > 60 && red - blue > 60;
	};
}

function isBluish(raster: Raster): (x: number, y: number) => boolean {
	return (x, y) => {
		const { blue, green, red } = getRgb(raster, x, y);

		return blue - green > 60 && blue - red > 60;
	};
}

/** Anchors (red outer, blue inner) rendered at 40 px/module, cached per shape pair. */
function renderGeometry(anchorsOuterShape: AnchorsOuterShape, anchorsInnerShape: AnchorsInnerShape): Raster {
	const KEY = `${anchorsOuterShape}/${anchorsInnerShape}`;
	const CACHED = GEOMETRY_RASTERS.get(KEY);

	if (CACHED != null) return CACHED;

	const OPTIONS = makeOptions(EMPTY, {
		anchorsFills: makeAnchorsFills({ inner: BLUE, outer: RED }),
		anchorsInnerShape,
		anchorsOuterShape,
		height: GEOMETRY_WIDTH,
		paddingInModules: PADDING_IN_MODULES,
		width: GEOMETRY_WIDTH,
	});

	const RASTER = rasterize(renderQrCodeSvg(OPTIONS).svg, GEOMETRY_WIDTH);

	GEOMETRY_RASTERS.set(KEY, RASTER);

	return RASTER;
}

/** Runs of "inner" (blue), "outer" (red) and "light" samples along a ray from the anchor center, in modules. */
function getAnchorRay(raster: Raster, position: AnchorPosition, angleInDegrees: number): RadialRun[] {
	const [ORIGIN_ROW, ORIGIN_COLUMN] = getFinderOrigin(SIZE, position);

	return getRadialRuns({
		angleInDegrees,
		classify: (x, y) => {
			if (getBlueCoverage(raster, x, y) >= 0.5) return "inner";
			if (getRedCoverage(raster, x, y) >= 0.5) return "outer";

			return "light";
		},
		lengthInModules: RAY_LENGTH_IN_MODULES,
		origin: [
			(ORIGIN_COLUMN + PADDING_IN_MODULES + 3.5) * GEOMETRY_PIXELS_PER_MODULE,
			(ORIGIN_ROW + PADDING_IN_MODULES + 3.5) * GEOMETRY_PIXELS_PER_MODULE,
		],
		pixelsPerModule: GEOMETRY_PIXELS_PER_MODULE,
		raster,
	});
}

/** Distance from the anchor center to the edge of the inner core along a ray. */
function getCoreReach(runs: readonly RadialRun[], label: string): number {
	expect(runs[0]?.kind, `${label}: the ray starts in the core`).toBe("inner");

	return runs[0]?.end ?? Number.NaN;
}

/** Light gap between the core edge and the first frame sample along a ray (`Infinity` when the ray meets no frame). */
function getCoreToFrameGap(runs: readonly RadialRun[], label: string): number {
	const CORE_END = getCoreReach(runs, label);
	const FRAME = runs.find((run) => run.kind === "outer");

	return FRAME == null ? Number.POSITIVE_INFINITY : FRAME.start - CORE_END;
}

/** Summed length, in modules, of every core run along a full diagonal (both half-rays from the anchor center). */
function getCoreDiagonalLength(raster: Raster, position: AnchorPosition, angles: readonly [number, number]): number {
	return angles
		.flatMap((angleInDegrees) => getAnchorRay(raster, position, angleInDegrees))
		.filter((run) => run.kind === "inner")
		.reduce((total, run) => total + run.end - run.start, 0);
}

function expectNear(actual: number, expected: number, label: string): void {
	expect(Math.abs(actual - expected), `${label}: ${actual.toFixed(3)} vs ${expected}`).toBeLessThanOrEqual(
		GEOMETRY_TOLERANCE_IN_MODULES,
	);
}

/** Renders an inner core builder alone (local 7×7 frame at 40 px/unit) and returns its reach along a ray. */
function getBuilderReach(path: string, angleInDegrees: number): number {
	const SIDE = FINDER_SIZE_IN_MODULES * GEOMETRY_PIXELS_PER_MODULE;
	const RASTER = rasterize(
		`<svg xmlns="http://www.w3.org/2000/svg" width="${SIDE}" height="${SIDE}" viewBox="0 0 ${SIDE} ${SIDE}"><path d="${path}" fill="#000000"/></svg>`,
		SIDE,
	);
	const RUNS = getRadialRuns({
		angleInDegrees,
		classify: (x, y) => (getDarkCoverage(RASTER, x, y) >= 0.5 ? "dark" : "light"),
		lengthInModules: 3.4,
		origin: [SIDE / 2, SIDE / 2],
		pixelsPerModule: GEOMETRY_PIXELS_PER_MODULE,
		raster: RASTER,
	});

	expect(RUNS[0]?.kind).toBe("dark");

	return RUNS[0]?.end ?? Number.NaN;
}

function buildInner(innerShape: AnchorsInnerShape, outerShape: AnchorsOuterShape, positionIndex = 0): string {
	return getInnerShapeBuilder({ innerShape, outerShape })({ frame: LOCAL_FRAME, positionIndex });
}

// ─── Tests ────────────────────────────────────────────────────────────────────

beforeAll(async () => {
	await ensureResvg();
});

describe("renderQrCodeSvg anchors", () => {
	describe("finder ratio 1:1:3:1:1 along each center row and column, at all three positions", () => {
		it.each(ANCHORS_OUTER_SHAPES)("outer %s (square inner)", (anchorsOuterShape) => {
			const TOLERANCE = TIGHT_OUTER_SHAPES.includes(anchorsOuterShape) ? 0.25 : 0.5;

			expectFinderRatio(renderAnchors(ENCODED, anchorsOuterShape, "square"), TOLERANCE);
		});

		it.each(ANCHORS_INNER_SHAPES)("inner %s (square outer)", (anchorsInnerShape) => {
			const TOLERANCE = TIGHT_INNER_SHAPES.includes(anchorsInnerShape) ? 0.25 : 0.5;

			expectFinderRatio(renderAnchors(ENCODED, "square", anchorsInnerShape), TOLERANCE);
		});
	});

	describe("bounds", () => {
		it.each(ANCHORS_OUTER_SHAPES)("outer %s stays inside the 7×7 finder area", (anchorsOuterShape) => {
			const RASTER = renderAnchors(EMPTY, anchorsOuterShape, "square");

			expect(getStrayPixels(RASTER, isReddish(RASTER), 0, FINDER_SIZE_IN_MODULES)).toEqual([]);
		});

		it.each(ANCHORS_INNER_SHAPES)("inner %s stays inside the 3×3 core", (anchorsInnerShape) => {
			const RASTER = renderAnchors(EMPTY, "square", anchorsInnerShape);

			expect(getStrayPixels(RASTER, isBluish(RASTER), 2, 3)).toEqual([]);
		});

		it("draws the outer and inner glyphs of all three anchors", () => {
			const RASTER = renderAnchors(EMPTY, "square", "square");

			ANCHOR_POSITIONS.forEach((position) => {
				const [ORIGIN_ROW, ORIGIN_COLUMN] = getFinderOrigin(SIZE, position);
				const LEFT = (ORIGIN_COLUMN + PADDING_IN_MODULES) * PIXELS_PER_MODULE;
				const TOP = (ORIGIN_ROW + PADDING_IN_MODULES) * PIXELS_PER_MODULE;

				expect(isReddish(RASTER)(LEFT + 5, TOP + 35), `${position} outer`).toBe(true);
				expect(isBluish(RASTER)(LEFT + 35, TOP + 35), `${position} inner`).toBe(true);
			});
		});
	});

	describe("outer circle frame with the inner circle core", () => {
		it("is a ring between two concentric true circles of radius 2.7 and 3.5, at all three positions", () => {
			const RASTER = renderGeometry("circle", "circle");

			ANCHOR_POSITIONS.forEach((position) => {
				SIXTEEN_ANGLES.forEach((angleInDegrees) => {
					const LABEL = `${position} ${angleInDegrees}°`;
					const FRAME_RUNS = getAnchorRay(RASTER, position, angleInDegrees).filter((run) => run.kind === "outer");

					expect(FRAME_RUNS, LABEL).toHaveLength(1);
					expectNear(FRAME_RUNS[0]?.start ?? Number.NaN, CIRCLE_FRAME_HOLE_RADIUS, `${LABEL} hole`);
					expectNear(FRAME_RUNS[0]?.end ?? Number.NaN, CIRCLE_FRAME_OUTER_RADIUS, `${LABEL} outer edge`);
				});
			});
		});

		it("holds a concentric true-circle core of radius 1.5, leaving a 1.2-module light gap at every angle", () => {
			const RASTER = renderGeometry("circle", "circle");

			ANCHOR_POSITIONS.forEach((position) => {
				SIXTEEN_ANGLES.forEach((angleInDegrees) => {
					const LABEL = `${position} ${angleInDegrees}°`;
					const RUNS = getAnchorRay(RASTER, position, angleInDegrees);

					expectNear(getCoreReach(RUNS, LABEL), CIRCLE_CORE_RADIUS, `${LABEL} core`);
					expectNear(getCoreToFrameGap(RUNS, LABEL), CIRCLE_FRAME_HOLE_RADIUS - CIRCLE_CORE_RADIUS, `${LABEL} gap`);
				});
			});
		});

		it("reads 0.8 : 1.2 : 3 : 1.2 : 0.8 across the center row and column, within ±0.5 of 1:1:3:1:1", () => {
			const RASTER = renderGeometry("circle", "circle");

			ANCHOR_POSITIONS.forEach((position) => {
				const [LEFT, RIGHT, UP, DOWN] = [180, 0, 270, 90].map((angleInDegrees) =>
					getAnchorRay(RASTER, position, angleInDegrees).filter((run) => run.end <= CIRCLE_FRAME_OUTER_RADIUS + 0.5),
				);

				const LINES: readonly { after: RadialRun[]; axis: string; before: RadialRun[] }[] = [
					{ after: RIGHT, axis: "row", before: LEFT },
					{ after: DOWN, axis: "column", before: UP },
				];

				LINES.forEach(({ after, axis, before }) => {
					// Ring, light gap, core diameter, light gap, ring
					const RUNS = [
						before[2].end - before[2].start,
						before[1].end - before[1].start,
						before[0].end + after[0].end,
						after[1].end - after[1].start,
						after[2].end - after[2].start,
					];

					expect(
						before.slice(0, 3).map((run) => run.kind),
						`${position} ${axis}`,
					).toEqual(["inner", "light", "outer"]);
					expect(
						after.slice(0, 3).map((run) => run.kind),
						`${position} ${axis}`,
					).toEqual(["inner", "light", "outer"]);
					[0.8, 1.2, 3, 1.2, 0.8].forEach((expected, index) => {
						expectNear(RUNS[index], expected, `${position} ${axis} run ${index}`);
					});
				});
			});

			expectFinderRatio(renderAnchors(ENCODED, "circle", "circle"), 0.5);
		});

		it("stays inside the 7×7 finder area", () => {
			const RASTER = renderAnchors(EMPTY, "circle", "circle");

			expect(getStrayPixels(RASTER, isReddish(RASTER), 0, FINDER_SIZE_IN_MODULES)).toEqual([]);
		});
	});

	describe("inner circle core outside the circle frame", () => {
		it.each(NON_CIRCLE_OUTER_SHAPES)(
			"inside the %s frame: a rounded disc touching the middle of each core side, reaching ≈1.62 modules along the diagonals",
			(anchorsOuterShape) => {
				const RASTER = renderGeometry(anchorsOuterShape, "circle");

				ANCHOR_POSITIONS.forEach((position) => {
					AXIS_ANGLES.forEach((angleInDegrees) => {
						const LABEL = `${position} ${angleInDegrees}°`;

						expectNear(getCoreReach(getAnchorRay(RASTER, position, angleInDegrees), LABEL), 1.5, LABEL);
					});

					DIAGONAL_ANGLES.forEach((angleInDegrees) => {
						const LABEL = `${position} ${angleInDegrees}°`;

						expectNear(
							getCoreReach(getAnchorRay(RASTER, position, angleInDegrees), LABEL),
							ROUNDED_DISC_DIAGONAL_REACH,
							LABEL,
						);
					});
				});
			},
		);

		it.each(NON_CIRCLE_OUTER_SHAPES)("inside the %s frame: stays inside the 3×3 core", (anchorsOuterShape) => {
			const RASTER = renderAnchors(EMPTY, anchorsOuterShape, "circle");

			expect(getStrayPixels(RASTER, isBluish(RASTER), 2, 3)).toEqual([]);
		});
	});

	describe("getInnerShapeBuilder", () => {
		it("inside the circle frame, builds the circle core as a true circle of radius 1.5 around the anchor center", () => {
			const PATH = buildInner("circle", "circle");

			SIXTEEN_ANGLES.forEach((angleInDegrees) => {
				expectNear(getBuilderReach(PATH, angleInDegrees), CIRCLE_CORE_RADIUS, `${angleInDegrees}°`);
			});
		});

		it("inside every other frame, builds the same rounded disc (1.5 on the axes, ≈1.62 on the diagonals)", () => {
			const PATH = buildInner("circle", "square");

			AXIS_ANGLES.forEach((angleInDegrees) => {
				expectNear(getBuilderReach(PATH, angleInDegrees), 1.5, `${angleInDegrees}°`);
			});

			DIAGONAL_ANGLES.forEach((angleInDegrees) => {
				expectNear(getBuilderReach(PATH, angleInDegrees), ROUNDED_DISC_DIAGONAL_REACH, `${angleInDegrees}°`);
			});

			NON_CIRCLE_OUTER_SHAPES.forEach((outerShape) => {
				expect(buildInner("circle", outerShape), outerShape).toBe(PATH);
			});
		});

		it.each(NON_CIRCLE_INNER_SHAPES)("builds the %s core the same way inside every frame", (innerShape) => {
			[0, 1, 2].forEach((positionIndex) => {
				const SQUARE_FRAME_PATH = buildInner(innerShape, "square", positionIndex);

				expect(SQUARE_FRAME_PATH.length).toBeGreaterThan(0);
				ANCHORS_OUTER_SHAPES.forEach((outerShape) => {
					expect(buildInner(innerShape, outerShape, positionIndex), `${outerShape} #${positionIndex}`).toBe(
						SQUARE_FRAME_PATH,
					);
				});
			});
		});
	});

	describe("getAnchorShapeWarnings", () => {
		it.each(NON_CIRCLE_INNER_SHAPES)("warns once for the circle frame with the %s core", (innerShape) => {
			expect(getAnchorShapeWarnings({ innerShape, outerShape: "circle" })).toEqual([CIRCLE_FRAME_WARNING]);
		});

		it("does not warn for the circle frame with the circle core", () => {
			expect(getAnchorShapeWarnings({ innerShape: "circle", outerShape: "circle" })).toEqual([]);
		});

		it("does not warn for any other frame, whatever the core", () => {
			const WARNED = NON_CIRCLE_OUTER_SHAPES.flatMap((outerShape) =>
				ANCHORS_INNER_SHAPES.filter((innerShape) => getAnchorShapeWarnings({ innerShape, outerShape }).length > 0).map(
					(innerShape) => `${outerShape}/${innerShape}`,
				),
			);

			expect(WARNED).toEqual([]);
		});
	});

	describe("R1: light gap of at least 1 module between the core and the frame hole", () => {
		it.each(NON_CIRCLE_OUTER_SHAPES)(
			"outer %s (square core): along both axes and both diagonals, at all three positions",
			(anchorsOuterShape) => {
				const RASTER = renderGeometry(anchorsOuterShape, "square");

				ANCHOR_POSITIONS.forEach((position) => {
					[...AXIS_ANGLES, ...DIAGONAL_ANGLES].forEach((angleInDegrees) => {
						const LABEL = `${position} ${angleInDegrees}°`;
						const GAP = getCoreToFrameGap(getAnchorRay(RASTER, position, angleInDegrees), LABEL);

						expect(GAP, LABEL).toBeGreaterThanOrEqual(MINIMUM_CORE_TO_FRAME_GAP - GEOMETRY_TOLERANCE_IN_MODULES);
					});
				});
			},
		);

		it("outer circle (circle core): 1.2 modules along both axes and both diagonals", () => {
			const RASTER = renderGeometry("circle", "circle");

			ANCHOR_POSITIONS.forEach((position) => {
				[...AXIS_ANGLES, ...DIAGONAL_ANGLES].forEach((angleInDegrees) => {
					const LABEL = `${position} ${angleInDegrees}°`;

					expect(
						getCoreToFrameGap(getAnchorRay(RASTER, position, angleInDegrees), LABEL),
						LABEL,
					).toBeGreaterThanOrEqual(1.2 - GEOMETRY_TOLERANCE_IN_MODULES);
				});
			});
		});
	});

	describe("R2: rounded frames keep a corner radius ≤ 2.5 (frame run along each diagonal ≥ 0.7 module)", () => {
		it.each(ROUNDED_OUTER_SHAPES)("outer %s, at all three positions", (anchorsOuterShape) => {
			const RASTER = renderGeometry(anchorsOuterShape, anchorsOuterShape === "circle" ? "circle" : "square");

			ANCHOR_POSITIONS.forEach((position) => {
				DIAGONAL_ANGLES.forEach((angleInDegrees) => {
					const LABEL = `${position} ${angleInDegrees}°`;
					const LONGEST_FRAME_RUN = Math.max(
						0,
						...getAnchorRay(RASTER, position, angleInDegrees)
							.filter((run) => run.kind === "outer")
							.map((run) => run.end - run.start),
					);

					expect(LONGEST_FRAME_RUN, LABEL).toBeGreaterThanOrEqual(MINIMUM_FRAME_DIAGONAL_RUN);
				});
			});
		});
	});

	describe("R3: the anchor core covers at least 3 modules along each diagonal", () => {
		function expectCoreDiagonals(raster: Raster): void {
			ANCHOR_POSITIONS.forEach((position) => {
				FULL_DIAGONALS.forEach((angles) => {
					const LABEL = `${position} ${angles.join("°/")}°`;

					expect(getCoreDiagonalLength(raster, position, angles), LABEL).toBeGreaterThanOrEqual(
						MINIMUM_CORE_DIAGONAL_LENGTH - GEOMETRY_TOLERANCE_IN_MODULES,
					);
				});
			});
		}

		it.each(ANCHORS_INNER_SHAPES)("inner %s (square frame), at all three positions", (anchorsInnerShape) => {
			expectCoreDiagonals(renderGeometry("square", anchorsInnerShape));
		});

		it("inner circle (circle frame): the boundary case, a diameter of exactly 3, at all three positions", () => {
			expectCoreDiagonals(renderGeometry("circle", "circle"));
		});
	});
});
