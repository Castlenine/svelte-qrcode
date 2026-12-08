import type { Frame, Point } from "./path.js";
import type { Raster } from "$test-helpers/render-svg.js";

import { beforeAll, describe, expect, it } from "vitest";

import { ensureResvg, rasterize } from "$test-helpers/render-svg.js";
import { getDarkCoverage, getRadialRuns } from "$test-helpers/raster-geometry.js";

import { roundedDiscPath } from "./path.js";

// ─── Fixtures ─────────────────────────────────────────────────────────────────

const PIXELS_PER_UNIT = 50;
const CANVAS_IN_UNITS = 6;
const CANVAS_IN_PX = CANVAS_IN_UNITS * PIXELS_PER_UNIT;
const RADIUS = 2;
const CENTER: Point = [3, 3];
// The cubic handle ratio that best approximates a circle: 4 / 3 · (√2 − 1)
const CIRCLE_HANDLE_RATIO = 0.5523;
const TOLERANCE_IN_UNITS = 0.03;

const IDENTITY_FRAME: Frame = {
	isMirroredX: false,
	isMirroredY: false,
	originX: 0,
	originY: 0,
	span: CANVAS_IN_UNITS,
	unitHeight: PIXELS_PER_UNIT,
	unitWidth: PIXELS_PER_UNIT,
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

function renderPath(pathData: string, widthInPx = CANVAS_IN_PX, heightInPx = CANVAS_IN_PX): Raster {
	const SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="${widthInPx}" height="${heightInPx}" viewBox="0 0 ${widthInPx} ${heightInPx}"><path d="${pathData}" fill="#000000"/></svg>`;

	return rasterize(SVG, widthInPx);
}

function renderDisc(handleRatio: number): Raster {
	return renderPath(roundedDiscPath({ center: CENTER, frame: IDENTITY_FRAME, handleRatio, radius: RADIUS }));
}

/** Distance in units from the disc center to its edge (last pixel covered ≥ 50%) along `angleInDegrees`. */
function getReach(raster: Raster, angleInDegrees: number, center: Point = CENTER): number {
	const RUNS = getRadialRuns({
		angleInDegrees,
		classify: (x, y) => (getDarkCoverage(raster, x, y) >= 0.5 ? "dark" : "light"),
		lengthInModules: CANVAS_IN_UNITS / 2,
		origin: [center[0] * PIXELS_PER_UNIT, center[1] * PIXELS_PER_UNIT],
		pixelsPerModule: PIXELS_PER_UNIT,
		raster,
	});

	expect(RUNS[0]?.kind, `ray ${angleInDegrees}° starts inside the disc`).toBe("dark");

	return RUNS[0]?.end ?? Number.NaN;
}

function getDarkPixelBounds(raster: Raster): { bottom: number; left: number; right: number; top: number } {
	const DARK = Array.from({ length: raster.width * raster.height }, (_, index) => ({
		x: index % raster.width,
		y: Math.floor(index / raster.width),
	})).filter(({ x, y }) => getDarkCoverage(raster, x, y) >= 0.5);

	return {
		bottom: Math.max(...DARK.map(({ y }) => y)) + 1,
		left: Math.min(...DARK.map(({ x }) => x)),
		right: Math.max(...DARK.map(({ x }) => x)) + 1,
		top: Math.min(...DARK.map(({ y }) => y)),
	};
}

/** Every number of the path data, paired as absolute (x, y) points in drawing order. */
function getPathPoints(pathData: string): [number, number][] {
	const NUMBERS = pathData
		.split(/[^\d.-]+/)
		.filter((token) => token.length > 0)
		.map(Number);

	return Array.from({ length: Math.floor(NUMBERS.length / 2) }, (_, index) => [
		NUMBERS[index * 2],
		NUMBERS[index * 2 + 1],
	]);
}

// ─── Tests ────────────────────────────────────────────────────────────────────

beforeAll(async () => {
	await ensureResvg();
});

describe("roundedDiscPath", () => {
	describe("shape", () => {
		it("draws a true circle of the given radius with a handle ratio of about 0.552", () => {
			const RASTER = renderDisc(CIRCLE_HANDLE_RATIO);
			const REACHES = Array.from({ length: 16 }, (_, index) => getReach(RASTER, index * 22.5));

			REACHES.forEach((reach, index) => {
				expect(Math.abs(reach - RADIUS), `${index * 22.5}°: ${reach}`).toBeLessThanOrEqual(TOLERANCE_IN_UNITS);
			});
		});

		it.each([0, 0.3, CIRCLE_HANDLE_RATIO, 0.7, 1])(
			"handle ratio %d: touches the middle of each side of its bounding square",
			(handleRatio) => {
				const RASTER = renderDisc(handleRatio);

				[0, 90, 180, 270].forEach((angleInDegrees) => {
					expect(Math.abs(getReach(RASTER, angleInDegrees) - RADIUS), `${angleInDegrees}°`).toBeLessThanOrEqual(
						TOLERANCE_IN_UNITS,
					);
				});
			},
		);

		// A cubic quarter from (r, 0) to (0, r) with tangent handles of length k·r passes the diagonal at
		// t = 0.5, at √2 · r · (0.5 + 0.375 k) from the center
		it.each([
			[0, Math.SQRT2 * RADIUS * 0.5],
			[CIRCLE_HANDLE_RATIO, RADIUS],
			[0.7, Math.SQRT2 * RADIUS * (0.5 + 0.375 * 0.7)],
			[1, Math.SQRT2 * RADIUS * 0.875],
		])("handle ratio %d: reaches %d units from the center along each diagonal", (handleRatio, expectedReach) => {
			const RASTER = renderDisc(handleRatio);

			[45, 135, 225, 315].forEach((angleInDegrees) => {
				const REACH = getReach(RASTER, angleInDegrees);

				expect(Math.abs(REACH - expectedReach), `${angleInDegrees}°: ${REACH}`).toBeLessThanOrEqual(TOLERANCE_IN_UNITS);
			});
		});

		it("bulges farther along the diagonals as the handle ratio grows", () => {
			const REACHES = [0, 0.25, 0.5, 0.75, 1].map((handleRatio) => getReach(renderDisc(handleRatio), 45));

			REACHES.slice(1).forEach((reach, index) => {
				expect(reach - REACHES[index], REACHES.join(" < ")).toBeGreaterThan(0.1);
			});
		});

		it.each([0, CIRCLE_HANDLE_RATIO, 1])("handle ratio %d: stays inside its bounding square", (handleRatio) => {
			const BOUNDS = getDarkPixelBounds(renderDisc(handleRatio));
			const LOW = (CENTER[0] - RADIUS) * PIXELS_PER_UNIT;
			const HIGH = (CENTER[0] + RADIUS) * PIXELS_PER_UNIT;

			expect(BOUNDS.left).toBeGreaterThanOrEqual(LOW - 1);
			expect(BOUNDS.top).toBeGreaterThanOrEqual(LOW - 1);
			expect(BOUNDS.right).toBeLessThanOrEqual(HIGH + 1);
			expect(BOUNDS.bottom).toBeLessThanOrEqual(HIGH + 1);
		});
	});

	describe("path data", () => {
		it("is one closed subpath of four cubic curves, drawn clockwise on screen", () => {
			const PATH = roundedDiscPath({ center: CENTER, frame: IDENTITY_FRAME, handleRatio: 0.6, radius: RADIUS });
			const POINTS = getPathPoints(PATH);
			// Shoelace sum in screen coordinates (y down): positive means clockwise
			const DOUBLE_AREA = POINTS.reduce((sum, [x, y], index) => {
				const [NEXT_X, NEXT_Y] = POINTS[(index + 1) % POINTS.length];

				return sum + x * NEXT_Y - NEXT_X * y;
			}, 0);

			expect(PATH.trim().startsWith("M")).toBe(true);
			expect(PATH.trim().endsWith("Z")).toBe(true);
			expect(PATH.match(/M/g)).toHaveLength(1);
			// Start point + 4 × (2 handles + end point)
			expect(POINTS).toHaveLength(13);
			expect(DOUBLE_AREA).toBeGreaterThan(0);
		});
	});

	describe("frame", () => {
		it("maps the center and radius through the frame origin and unit sizes (an ellipse for unequal units)", () => {
			const FRAME: Frame = { ...IDENTITY_FRAME, originX: 20, originY: 10, unitHeight: 25, unitWidth: 50 };
			const RASTER = renderPath(
				roundedDiscPath({ center: [2, 4], frame: FRAME, handleRatio: CIRCLE_HANDLE_RATIO, radius: 1 }),
			);

			// Center (20 + 2·50, 10 + 4·25) = (120, 110); half extents 50 × 25 px
			expect(getDarkPixelBounds(RASTER)).toEqual({ bottom: 135, left: 70, right: 170, top: 85 });
		});

		it("mirrors the center inside the span on a mirrored axis", () => {
			const FRAME: Frame = { ...IDENTITY_FRAME, isMirroredX: true, isMirroredY: true, span: 6 };
			const RASTER = renderPath(
				roundedDiscPath({ center: [1.5, 2], frame: FRAME, handleRatio: CIRCLE_HANDLE_RATIO, radius: 1 }),
			);

			// u 1.5 → 6 − 1.5 = 4.5, v 2 → 4: center (225, 200) px, radius 50 px
			expect(getDarkPixelBounds(RASTER)).toEqual({ bottom: 250, left: 175, right: 275, top: 150 });
		});
	});

	describe("invalid options (programmer errors)", () => {
		it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY])("throws for radius %d", (radius) => {
			expect(() => roundedDiscPath({ center: CENTER, frame: IDENTITY_FRAME, handleRatio: 0.5, radius })).toThrow();
		});

		it.each([-0.1, 1.1, Number.NaN])("throws for handle ratio %d (outside 0..1)", (handleRatio) => {
			expect(() => roundedDiscPath({ center: CENTER, frame: IDENTITY_FRAME, handleRatio, radius: RADIUS })).toThrow();
		});

		it.each([0, 1])("accepts the handle ratio bound %d", (handleRatio) => {
			expect(() =>
				roundedDiscPath({ center: CENTER, frame: IDENTITY_FRAME, handleRatio, radius: RADIUS }),
			).not.toThrow();
		});
	});
});
