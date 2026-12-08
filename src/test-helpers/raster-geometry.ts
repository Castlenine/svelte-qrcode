import type { Raster } from "./render-svg.js";

import { getRgb } from "./render-svg.js";

// ─── Types ──────────────────────────────────────────────────────────────────────

/** A stretch of samples of the same kind along a ray, in modules from the ray origin. */
interface RadialRun {
	end: number;
	kind: string;
	start: number;
}

// ─── Constants ──────────────────────────────────────────────────────────────────

const CHANNEL_MAX = 255;
// Sub-pixel sampling step along a ray, in pixels
const RAY_STEP_IN_PX = 0.25;

// ─── Coverage ───────────────────────────────────────────────────────────────────

/** Share of the pixel covered by black over white (0 = white, 1 = black). */
function getDarkCoverage(raster: Raster, x: number, y: number): number {
	const { blue, green, red } = getRgb(raster, x, y);

	return 1 - (red + green + blue) / (3 * CHANNEL_MAX);
}

/** Share of the pixel covered by pure red (`#ff0000`) over white. */
function getRedCoverage(raster: Raster, x: number, y: number): number {
	const { blue, red } = getRgb(raster, x, y);

	return Math.max(0, red - blue) / CHANNEL_MAX;
}

/** Share of the pixel covered by pure blue (`#0000ff`) over white. */
function getBlueCoverage(raster: Raster, x: number, y: number): number {
	const { blue, red } = getRgb(raster, x, y);

	return Math.max(0, blue - red) / CHANNEL_MAX;
}

/** Mean dark coverage of the pixel box `[left, left + width) × [top, top + height)` (0..1). */
function getBoxDarkCoverage(raster: Raster, box: { height: number; left: number; top: number; width: number }): number {
	const TOTAL = Array.from({ length: box.width * box.height }, (_, index) => index).reduce(
		(sum, index) =>
			sum + getDarkCoverage(raster, box.left + (index % box.width), box.top + Math.floor(index / box.width)),
		0,
	);

	return TOTAL / (box.width * box.height);
}

// ─── Rays ───────────────────────────────────────────────────────────────────────

/**
 * Walks a ray from `origin` (pixels) at `angleInDegrees` (0 = +x, 90 = +y) up to `lengthInModules`, classifying each
 * sample, and returns the runs of equal kinds with their start and end distances in modules.
 */
function getRadialRuns(options: {
	angleInDegrees: number;
	classify: (x: number, y: number) => string;
	lengthInModules: number;
	origin: readonly [number, number];
	pixelsPerModule: number;
	raster: Raster;
}): RadialRun[] {
	const ANGLE = (options.angleInDegrees * Math.PI) / 180;
	const STEP_IN_MODULES = RAY_STEP_IN_PX / options.pixelsPerModule;
	const SAMPLE_COUNT = Math.floor(options.lengthInModules / STEP_IN_MODULES) + 1;

	return Array.from({ length: SAMPLE_COUNT }, (_, index) => index * STEP_IN_MODULES).reduce<RadialRun[]>(
		(runs, distance) => {
			const SAMPLE_X = options.origin[0] + distance * options.pixelsPerModule * Math.cos(ANGLE);
			const SAMPLE_Y = options.origin[1] + distance * options.pixelsPerModule * Math.sin(ANGLE);
			const IS_INSIDE =
				SAMPLE_X >= 0 && SAMPLE_Y >= 0 && SAMPLE_X < options.raster.width && SAMPLE_Y < options.raster.height;
			const KIND = IS_INSIDE ? options.classify(SAMPLE_X, SAMPLE_Y) : "outside";
			const LAST = runs.at(-1);

			if (LAST?.kind === KIND) {
				LAST.end = distance + STEP_IN_MODULES;

				return runs;
			}

			return [...runs, { end: distance + STEP_IN_MODULES, kind: KIND, start: distance }];
		},
		[],
	);
}

export type { RadialRun };

export { getBlueCoverage, getBoxDarkCoverage, getDarkCoverage, getRadialRuns, getRedCoverage };
