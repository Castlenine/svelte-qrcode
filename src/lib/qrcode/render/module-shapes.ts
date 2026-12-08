import type { Box, CornerSizes, Frame, Point } from "./path.js";
import type { ModulesShape } from "$lib/qrcode/types.js";

import {
	circlePath,
	cornerBoxPath,
	getRotatedSquarePoints,
	getStarPoints,
	polygonPath,
	rectanglePath,
} from "./path.js";
import { hashIntegerPair } from "./hash.js";

// ─── Types ──────────────────────────────────────────────────────────────────────

/** One dark module to draw, in a frame whose local unit square (0..1) is the module glyph area. */
interface ModuleGlyph {
	column: number;
	frame: Frame;
	/** Whether connected shapes may draw bridges toward dark neighbors (false when modules are gapped). */
	hasBridges: boolean;
	/** Bitmask of the dark orthogonal neighbors (`NEIGHBOR_*`); finder-pattern modules count as light. */
	neighbors: number;
	row: number;
}

type ModuleShapeBuilder = (glyph: ModuleGlyph) => string;

// ─── Constants ──────────────────────────────────────────────────────────────────

const NEIGHBOR_TOP = 1;
const NEIGHBOR_RIGHT = 2;
const NEIGHBOR_BOTTOM = 4;
const NEIGHBOR_LEFT = 8;

const UNIT_BOX: Box = { bottom: 1, left: 0, right: 1, top: 0 };
const UNIT_CENTER: Point = [0.5, 0.5];
const HALF = 0.5;

const SMALL_SQUARE_INSET = 0.075;
const SMALL_CIRCLE_RADIUS = 0.45;
const TILTED_SQUARE_HALF_SIDE = 0.39;
/** Tilt angles of `tilted-square`; with the half side above, every rotated square stays inside its cell. */
const TILTED_SQUARE_ANGLES_IN_DEGREES = [-20, -15, -10, -5, 0, 5, 10, 15, 20] as const;
const TILTED_SQUARE_SALT = 0x51ed;

const CONNECTED_CIRCLE_RADIUS = 0.45;
const CONNECTED_CIRCLE_BRIDGE_HALF_THICKNESS = 0.2;
const CLASSY_SMALL_RADIUS = 0.2;
/** Diagonal cut of the exposed `sharp` corners; deeper cuts leave isolated modules too faint to survive blur. */
const SHARP_CORNER_CUT = 0.35;
const BAR_HALF_THICKNESS = 0.4;

/** Half width of the flat at each `diamond` tip; sharp tips leave isolated modules too faint to survive blur. */
const DIAMOND_TIP_FLAT = 0.1;
const DIAMOND_POINTS: readonly Point[] = [
	[HALF - DIAMOND_TIP_FLAT, 0],
	[HALF + DIAMOND_TIP_FLAT, 0],
	[1, HALF - DIAMOND_TIP_FLAT],
	[1, HALF + DIAMOND_TIP_FLAT],
	[HALF + DIAMOND_TIP_FLAT, 1],
	[HALF - DIAMOND_TIP_FLAT, 1],
	[0, HALF + DIAMOND_TIP_FLAT],
	[0, HALF - DIAMOND_TIP_FLAT],
];

const CROSS_ARM_START = 0.3;
const CROSS_ARM_END = 0.7;
const CROSS_POINTS: readonly Point[] = [
	[CROSS_ARM_START, 0],
	[CROSS_ARM_END, 0],
	[CROSS_ARM_END, CROSS_ARM_START],
	[1, CROSS_ARM_START],
	[1, CROSS_ARM_END],
	[CROSS_ARM_END, CROSS_ARM_END],
	[CROSS_ARM_END, 1],
	[CROSS_ARM_START, 1],
	[CROSS_ARM_START, CROSS_ARM_END],
	[0, CROSS_ARM_END],
	[0, CROSS_ARM_START],
	[CROSS_ARM_START, CROSS_ARM_START],
];

const OCTAGON_CUT = 0.3;
const OCTAGON_POINTS: readonly Point[] = [
	[OCTAGON_CUT, 0],
	[1 - OCTAGON_CUT, 0],
	[1, OCTAGON_CUT],
	[1, 1 - OCTAGON_CUT],
	[1 - OCTAGON_CUT, 1],
	[OCTAGON_CUT, 1],
	[0, 1 - OCTAGON_CUT],
	[0, OCTAGON_CUT],
];

const STAR_SPIKE_COUNT = 5;
const STAR_INNER_RADIUS = 0.4;
const STAR_POINTS = getStarPoints({
	center: UNIT_CENTER,
	getInnerRadius: () => STAR_INNER_RADIUS,
	getOuterRadius: () => HALF,
	spikeCount: STAR_SPIKE_COUNT,
});

// ─── Neighbors ──────────────────────────────────────────────────────────────────

/**
 * Tells whether a glyph has a dark neighbor on a side.
 * @param glyph - Module glyph.
 * @param side - One `NEIGHBOR_*` flag.
 * @returns Whether that neighbor is dark.
 */
function hasNeighbor(glyph: ModuleGlyph, side: number): boolean {
	return (glyph.neighbors & side) !== 0;
}

/**
 * Lists which corners are exposed: both sides adjacent to the corner have no dark neighbor.
 * @param glyph - Module glyph.
 * @returns Exposure of the top-left, top-right, bottom-right and bottom-left corners.
 */
function getExposedCorners(glyph: ModuleGlyph): readonly [boolean, boolean, boolean, boolean] {
	const HAS_TOP = hasNeighbor(glyph, NEIGHBOR_TOP);
	const HAS_RIGHT = hasNeighbor(glyph, NEIGHBOR_RIGHT);
	const HAS_BOTTOM = hasNeighbor(glyph, NEIGHBOR_BOTTOM);
	const HAS_LEFT = hasNeighbor(glyph, NEIGHBOR_LEFT);

	return [!HAS_TOP && !HAS_LEFT, !HAS_TOP && !HAS_RIGHT, !HAS_BOTTOM && !HAS_RIGHT, !HAS_BOTTOM && !HAS_LEFT];
}

/**
 * Gives a size to every exposed corner and 0 to the others.
 * @param glyph - Module glyph.
 * @param exposedSizes - Size per corner when exposed (top-left, top-right, bottom-right, bottom-left).
 * @returns Corner sizes.
 */
function sizeExposedCorners(glyph: ModuleGlyph, exposedSizes: CornerSizes): CornerSizes {
	const [TOP_LEFT, TOP_RIGHT, BOTTOM_RIGHT, BOTTOM_LEFT] = getExposedCorners(glyph);

	return [
		TOP_LEFT ? exposedSizes[0] : 0,
		TOP_RIGHT ? exposedSizes[1] : 0,
		BOTTOM_RIGHT ? exposedSizes[2] : 0,
		BOTTOM_LEFT ? exposedSizes[3] : 0,
	];
}

// ─── Independent shapes ─────────────────────────────────────────────────────────

/**
 * Draws a full-cell square.
 * @param glyph - Module glyph.
 * @returns Subpath.
 */
function buildSquare(glyph: ModuleGlyph): string {
	return rectanglePath(glyph.frame, UNIT_BOX);
}

/**
 * Draws a square inset from the cell edges.
 * @param glyph - Module glyph.
 * @returns Subpath.
 */
function buildSmallSquare(glyph: ModuleGlyph): string {
	const BOX: Box = {
		bottom: 1 - SMALL_SQUARE_INSET,
		left: SMALL_SQUARE_INSET,
		right: 1 - SMALL_SQUARE_INSET,
		top: SMALL_SQUARE_INSET,
	};

	return rectanglePath(glyph.frame, BOX);
}

/**
 * Draws a small square tilted by a deterministic angle derived from the module position.
 * @param glyph - Module glyph.
 * @returns Subpath.
 */
function buildTiltedSquare(glyph: ModuleGlyph): string {
	const HASH = hashIntegerPair(glyph.row * TILTED_SQUARE_SALT + glyph.column, TILTED_SQUARE_SALT);
	const ANGLE_IN_DEGREES = TILTED_SQUARE_ANGLES_IN_DEGREES[HASH % TILTED_SQUARE_ANGLES_IN_DEGREES.length] ?? 0;

	return polygonPath(glyph.frame, getRotatedSquarePoints(UNIT_CENTER, TILTED_SQUARE_HALF_SIDE, ANGLE_IN_DEGREES));
}

/**
 * Draws a circle filling the cell.
 * @param glyph - Module glyph.
 * @returns Subpath.
 */
function buildCircle(glyph: ModuleGlyph): string {
	return circlePath({ center: UNIT_CENTER, frame: glyph.frame, radius: HALF });
}

/**
 * Draws a circle smaller than the cell.
 * @param glyph - Module glyph.
 * @returns Subpath.
 */
function buildSmallCircle(glyph: ModuleGlyph): string {
	return circlePath({ center: UNIT_CENTER, frame: glyph.frame, radius: SMALL_CIRCLE_RADIUS });
}

/**
 * Draws a square with two opposite rounded corners (top-left and bottom-right).
 * @param glyph - Module glyph.
 * @returns Subpath.
 */
function buildLeaf(glyph: ModuleGlyph): string {
	return cornerBoxPath({ box: UNIT_BOX, frame: glyph.frame, sizes: [HALF, 0, HALF, 0], style: "round" });
}

/**
 * Draws a diamond reaching the middle of each cell side, each tip blunted by a small flat.
 * @param glyph - Module glyph.
 * @returns Subpath.
 */
function buildDiamond(glyph: ModuleGlyph): string {
	return polygonPath(glyph.frame, DIAMOND_POINTS);
}

/**
 * Draws a five-pointed star.
 * @param glyph - Module glyph.
 * @returns Subpath.
 */
function buildStar(glyph: ModuleGlyph): string {
	return polygonPath(glyph.frame, STAR_POINTS);
}

/**
 * Draws a plus sign spanning the cell.
 * @param glyph - Module glyph.
 * @returns Subpath.
 */
function buildCross(glyph: ModuleGlyph): string {
	return polygonPath(glyph.frame, CROSS_POINTS);
}

/**
 * Draws a regular-looking octagon filling the cell.
 * @param glyph - Module glyph.
 * @returns Subpath.
 */
function buildOctagon(glyph: ModuleGlyph): string {
	return polygonPath(glyph.frame, OCTAGON_POINTS);
}

// ─── Connected shapes ───────────────────────────────────────────────────────────

/**
 * Draws a circle with half-bridges reaching the shared edge of every dark neighbor.
 * @param glyph - Module glyph.
 * @returns Subpaths.
 */
function buildConnectedCircle(glyph: ModuleGlyph): string {
	const CIRCLE = circlePath({ center: UNIT_CENTER, frame: glyph.frame, radius: CONNECTED_CIRCLE_RADIUS });

	if (!glyph.hasBridges) return CIRCLE;

	const NEAR = HALF - CONNECTED_CIRCLE_BRIDGE_HALF_THICKNESS;
	const FAR = HALF + CONNECTED_CIRCLE_BRIDGE_HALF_THICKNESS;
	const BRIDGES: readonly (readonly [number, Box])[] = [
		[NEIGHBOR_TOP, { bottom: HALF, left: NEAR, right: FAR, top: 0 }],
		[NEIGHBOR_RIGHT, { bottom: FAR, left: HALF, right: 1, top: NEAR }],
		[NEIGHBOR_BOTTOM, { bottom: 1, left: NEAR, right: FAR, top: HALF }],
		[NEIGHBOR_LEFT, { bottom: FAR, left: 0, right: HALF, top: NEAR }],
	];

	return [
		CIRCLE,
		...BRIDGES.filter(([side]) => hasNeighbor(glyph, side)).map(([, box]) => rectanglePath(glyph.frame, box)),
	].join("");
}

/**
 * Draws a full-cell square whose exposed corners are rounded (an isolated module becomes a circle).
 * @param glyph - Module glyph.
 * @returns Subpath.
 */
function buildRounded(glyph: ModuleGlyph): string {
	const SIZES = sizeExposedCorners(glyph, [HALF, HALF, HALF, HALF]);

	return cornerBoxPath({ box: UNIT_BOX, frame: glyph.frame, sizes: SIZES, style: "round" });
}

/**
 * Like `rounded`, but an exposed corner whose two opposite sides both continue into dark neighbors (an elbow)
 * becomes a quarter disc spanning the whole cell.
 * @param glyph - Module glyph.
 * @returns Subpath.
 */
function buildExtraRounded(glyph: ModuleGlyph): string {
	const HAS_TOP = hasNeighbor(glyph, NEIGHBOR_TOP);
	const HAS_RIGHT = hasNeighbor(glyph, NEIGHBOR_RIGHT);
	const HAS_BOTTOM = hasNeighbor(glyph, NEIGHBOR_BOTTOM);
	const HAS_LEFT = hasNeighbor(glyph, NEIGHBOR_LEFT);
	const SIZES = sizeExposedCorners(glyph, [
		HAS_RIGHT && HAS_BOTTOM ? 1 : HALF,
		HAS_LEFT && HAS_BOTTOM ? 1 : HALF,
		HAS_LEFT && HAS_TOP ? 1 : HALF,
		HAS_RIGHT && HAS_TOP ? 1 : HALF,
	]);

	return cornerBoxPath({ box: UNIT_BOX, frame: glyph.frame, sizes: SIZES, style: "round" });
}

/**
 * Draws a full-cell square rounding only its exposed top-left and bottom-right corners.
 * @param glyph - Module glyph.
 * @returns Subpath.
 */
function buildClassy(glyph: ModuleGlyph): string {
	const SIZES = sizeExposedCorners(glyph, [HALF, 0, HALF, 0]);

	return cornerBoxPath({ box: UNIT_BOX, frame: glyph.frame, sizes: SIZES, style: "round" });
}

/**
 * Like `classy`, with the exposed top-right and bottom-left corners slightly rounded too.
 * @param glyph - Module glyph.
 * @returns Subpath.
 */
function buildClassyRounded(glyph: ModuleGlyph): string {
	const SIZES = sizeExposedCorners(glyph, [HALF, CLASSY_SMALL_RADIUS, HALF, CLASSY_SMALL_RADIUS]);

	return cornerBoxPath({ box: UNIT_BOX, frame: glyph.frame, sizes: SIZES, style: "round" });
}

/**
 * Draws a full-cell square whose exposed corners are cut diagonally (an isolated module becomes an octagon).
 * @param glyph - Module glyph.
 * @returns Subpath.
 */
function buildSharp(glyph: ModuleGlyph): string {
	const SIZES = sizeExposedCorners(glyph, [SHARP_CORNER_CUT, SHARP_CORNER_CUT, SHARP_CORNER_CUT, SHARP_CORNER_CUT]);

	return cornerBoxPath({ box: UNIT_BOX, frame: glyph.frame, sizes: SIZES, style: "cut" });
}

/**
 * Draws a horizontal band that runs to the cell edge toward dark left/right neighbors and ends rounded otherwise.
 * @param glyph - Module glyph.
 * @returns Subpath.
 */
function buildHorizontalBars(glyph: ModuleGlyph): string {
	const LEFT_END = hasNeighbor(glyph, NEIGHBOR_LEFT) ? 0 : BAR_HALF_THICKNESS;
	const RIGHT_END = hasNeighbor(glyph, NEIGHBOR_RIGHT) ? 0 : BAR_HALF_THICKNESS;
	const BOX: Box = { bottom: HALF + BAR_HALF_THICKNESS, left: 0, right: 1, top: HALF - BAR_HALF_THICKNESS };

	return cornerBoxPath({
		box: BOX,
		frame: glyph.frame,
		sizes: [LEFT_END, RIGHT_END, RIGHT_END, LEFT_END],
		style: "round",
	});
}

/**
 * Draws a vertical band that runs to the cell edge toward dark top/bottom neighbors and ends rounded otherwise.
 * @param glyph - Module glyph.
 * @returns Subpath.
 */
function buildVerticalBars(glyph: ModuleGlyph): string {
	const TOP_END = hasNeighbor(glyph, NEIGHBOR_TOP) ? 0 : BAR_HALF_THICKNESS;
	const BOTTOM_END = hasNeighbor(glyph, NEIGHBOR_BOTTOM) ? 0 : BAR_HALF_THICKNESS;
	const BOX: Box = { bottom: 1, left: HALF - BAR_HALF_THICKNESS, right: HALF + BAR_HALF_THICKNESS, top: 0 };

	return cornerBoxPath({
		box: BOX,
		frame: glyph.frame,
		sizes: [TOP_END, TOP_END, BOTTOM_END, BOTTOM_END],
		style: "round",
	});
}

// ─── Catalog ────────────────────────────────────────────────────────────────────

/** Path builder of every modules shape; each glyph stays inside its own cell. */
const MODULE_SHAPE_BUILDERS: Readonly<Record<ModulesShape, ModuleShapeBuilder>> = {
	circle: buildCircle,
	classy: buildClassy,
	"classy-rounded": buildClassyRounded,
	"connected-circle": buildConnectedCircle,
	cross: buildCross,
	diamond: buildDiamond,
	"extra-rounded": buildExtraRounded,
	"horizontal-bars": buildHorizontalBars,
	leaf: buildLeaf,
	octagon: buildOctagon,
	rounded: buildRounded,
	sharp: buildSharp,
	"small-circle": buildSmallCircle,
	"small-square": buildSmallSquare,
	square: buildSquare,
	star: buildStar,
	"tilted-square": buildTiltedSquare,
	"vertical-bars": buildVerticalBars,
};

export type { ModuleGlyph, ModuleShapeBuilder };

export { MODULE_SHAPE_BUILDERS, NEIGHBOR_BOTTOM, NEIGHBOR_LEFT, NEIGHBOR_RIGHT, NEIGHBOR_TOP };
