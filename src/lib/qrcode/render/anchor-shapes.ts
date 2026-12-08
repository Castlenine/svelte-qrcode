import type { AnchorsInnerShape, AnchorsOuterShape } from "$lib/qrcode/types.js";
import type { Box, CornerSizes, CornerStyle, Frame, Point } from "./path.js";

import { assertInvariant } from "$lib/qrcode/invariant.js";

import {
	circlePath,
	cornerBoxPath,
	formatPoint,
	getRotatedSquarePoints,
	getStarPoints,
	polygonPath,
	rectanglePath,
	roundedDiscPath,
} from "./path.js";
import { hashIntegerPair, hashToRange } from "./hash.js";

// ─── Types ──────────────────────────────────────────────────────────────────────

/**
 * One anchor to draw, in a frame whose local 7×7 square is the finder pattern. Shapes are designed for the
 * top-left anchor (its top-left corner points away from the symbol); the frame mirrors them for the others.
 */
interface AnchorGlyph {
	frame: Frame;
	/** Index of the anchor position (0 top-left, 1 top-right, 2 bottom-left), seeding deterministic variation. */
	positionIndex: number;
}

type AnchorShapeBuilder = (glyph: AnchorGlyph) => string;

// ─── Constants ──────────────────────────────────────────────────────────────────

/** Side of a finder pattern in modules. */
const ANCHOR_SIZE = 7;
const ANCHOR_CENTER: Point = [3.5, 3.5];
/** The outer frame is the ring between these boxes: 1 module thick. */
const FRAME_OUTER_BOX: Box = { bottom: 7, left: 0, right: 7, top: 0 };
const FRAME_HOLE_BOX: Box = { bottom: 6, left: 1, right: 6, top: 1 };
/** The inner shape fits the 3×3 core. */
const CORE_BOX: Box = { bottom: 5, left: 2, right: 5, top: 2 };
const CORE_HALF_SIDE = 1.5;

const INNER_TILTED_HALF_SIDE = 1.35;
/** Tilt angles of `tilted`; with the inner half side above, the rotated core stays inside its 3×3 area. */
const TILTED_ANGLES_IN_DEGREES = [-4, -3, 3, 4] as const;
const TILTED_SALT = 0x7a11;

const OUTER_JAGGED_SALT = 0x0a6e;
const INNER_JAGGED_SALT = 0x1a6e;
const BURST_SALT = 0xb057;

const DOT_RADIUS = 0.5;
const SCALLOPED_BAND_INSET = 0.15;
const CLOVER_LEAF_RADIUS = 0.75;
/** Half width of the `clover` cross bars, which keep the center row and column a solid 3-module run. */
const CLOVER_CROSS_HALF_WIDTH = 0.25;
const PILL_GAP = 0.05;
/** Half height of the bar joining the pills across the center line, which keeps a solid 3-module core run. */
const PILL_BRIDGE_HALF_SIZE = 0.6;
/** Control point inset of the `pinched` sides; each side curves inward by half of it. */
const PINCH_CONTROL_DEPTH = 0.4;
/**
 * Handle length of the inner `circle` quarter curves, as a share of the radius: a true circle is about 0.552; longer
 * handles push the curve toward the core corners.
 */
const INNER_CIRCLE_HANDLE_RATIO = 0.7;
const BURST_SPIKE_COUNT = 16;
/** Exponent of the superellipse the `burst` tips touch: the tips reach the core sides and bulge toward its corners. */
const BURST_SUPERELLIPSE_EXPONENT = 4;
/** Valley depth range of `burst`, as a share of the superellipse radius in the valley direction. */
const BURST_MIN_VALLEY_RATIO = 0.85;
const BURST_MAX_VALLEY_RATIO = 0.93;

/** Largest outer corner of a concentric ring; rounder outlines crowd the light gap around the core. */
const MAX_ROUNDED_OUTER_CORNER_SIZE = 2.5;
/** Largest hole corner of a concentric ring, which keeps at least 1 light module between the hole and the core. */
const MAX_HOLE_CORNER_SIZE = 1;

/**
 * Hole radius of the `circle` frame (outline radius 3.5), so its ring is 0.8 module thick and leaves 1.2 light
 * modules around the radius 1.5 `circle` core. A 1-module ring or a thicker one sits on the edge of finder detection
 * once the code is blurred at about 3 px per module; holes of 2.65 to 2.8 modules all detect reliably there.
 */
const CIRCLE_FRAME_HOLE_RADIUS = 2.7;

/** Outer chamfer of `cut-corner`; a deeper cut narrows the light gap between the hole chamfer and the core. */
const OUTER_CHAMFER_SIZE = 1.25;
/** Distance between the outer chamfer of `cut-corner` and its hole chamfer, so the ring stays 1 module thick. */
const CHAMFER_HOLE_OFFSET = Math.SQRT2 - 2;

/** Centers of the 24 modules forming the outer ring of a finder pattern. */
const RING_MODULE_CENTERS: readonly Point[] = [
	...Array.from({ length: ANCHOR_SIZE }, (_, index): Point => [index + 0.5, 0.5]),
	...Array.from({ length: ANCHOR_SIZE - 2 }, (_, index): Point => [6.5, index + 1.5]),
	...Array.from({ length: ANCHOR_SIZE }, (_, index): Point => [6.5 - index, 6.5]),
	...Array.from({ length: ANCHOR_SIZE - 2 }, (_, index): Point => [0.5, 5.5 - index]),
];

/** Dashes of the `dashed` frame: three per side, the corner dashes forming L shapes. */
const DASH_BOXES: readonly Box[] = [
	{ bottom: 1, left: 0, right: 2.25, top: 0 },
	{ bottom: 1, left: 2.75, right: 4.25, top: 0 },
	{ bottom: 1, left: 4.75, right: 7, top: 0 },
	{ bottom: 7, left: 0, right: 2.25, top: 6 },
	{ bottom: 7, left: 2.75, right: 4.25, top: 6 },
	{ bottom: 7, left: 4.75, right: 7, top: 6 },
	{ bottom: 2.25, left: 0, right: 1, top: 1 },
	{ bottom: 4.25, left: 0, right: 1, top: 2.75 },
	{ bottom: 6, left: 0, right: 1, top: 4.75 },
	{ bottom: 2.25, left: 6, right: 7, top: 1 },
	{ bottom: 4.25, left: 6, right: 7, top: 2.75 },
	{ bottom: 6, left: 6, right: 7, top: 4.75 },
];

/** Sides of a square traversed clockwise: start corner (as box factors), direction, inward normal. */
const CLOCKWISE_SIDES = [
	{ direction: [1, 0], normal: [0, 1], start: [0, 0] },
	{ direction: [0, 1], normal: [-1, 0], start: [1, 0] },
	{ direction: [-1, 0], normal: [0, -1], start: [1, 1] },
	{ direction: [0, -1], normal: [1, 0], start: [0, 1] },
] as const;

// ─── Helpers ────────────────────────────────────────────────────────────────────

/**
 * Draws the outer frame as a ring between the 7×7 box and the 5×5 hole, both with the same corner treatment.
 * @param options - Ring options.
 * @param options.frame - Coordinate frame.
 * @param options.holeSizes - Corner sizes of the hole.
 * @param options.outerSizes - Corner sizes of the outline.
 * @param options.style - Corner treatment.
 * @returns Outline and hole subpaths.
 */
function ringPath(options: {
	frame: Frame;
	holeSizes: CornerSizes;
	outerSizes: CornerSizes;
	style: CornerStyle;
}): string {
	const { frame, holeSizes, outerSizes, style } = options;

	return [
		cornerBoxPath({ box: FRAME_OUTER_BOX, frame, sizes: outerSizes, style }),
		cornerBoxPath({ box: FRAME_HOLE_BOX, frame, isHole: true, sizes: holeSizes, style }),
	].join("");
}

/**
 * Builds a ring builder with explicit outline and hole corner sizes.
 * @param options - Ring options.
 * @param options.holeSizes - Corner sizes of the hole.
 * @param options.outerSizes - Corner sizes of the outline.
 * @param options.style - Corner treatment.
 * @returns Anchor shape builder.
 */
function createRing(options: {
	holeSizes: CornerSizes;
	outerSizes: CornerSizes;
	style: CornerStyle;
}): AnchorShapeBuilder {
	return (glyph) => ringPath({ frame: glyph.frame, ...options });
}

/**
 * Builds a ring builder whose hole corners follow the outer corners 1 module inward (outer size minus 1), capped so
 * the light gap between the hole and the 3×3 core stays at least 1 module wide at the corners.
 * @param outerSizes - Outer corner sizes, at most `MAX_ROUNDED_OUTER_CORNER_SIZE`.
 * @param style - Corner treatment.
 * @returns Anchor shape builder.
 */
function createConcentricRing(outerSizes: CornerSizes, style: CornerStyle): AnchorShapeBuilder {
	assertInvariant(
		outerSizes.every((size) => size <= MAX_ROUNDED_OUTER_CORNER_SIZE),
		`outer corners above ${MAX_ROUNDED_OUTER_CORNER_SIZE} modules leave too little light around the core`,
	);

	const [TOP_LEFT, TOP_RIGHT, BOTTOM_RIGHT, BOTTOM_LEFT] = outerSizes;
	const toHoleSize = (size: number) => Math.min(Math.max(size - 1, 0), MAX_HOLE_CORNER_SIZE);
	const HOLE_SIZES: CornerSizes = [
		toHoleSize(TOP_LEFT),
		toHoleSize(TOP_RIGHT),
		toHoleSize(BOTTOM_RIGHT),
		toHoleSize(BOTTOM_LEFT),
	];

	return createRing({ holeSizes: HOLE_SIZES, outerSizes, style });
}

/**
 * Builds an inner shape builder drawing the 3×3 core with a corner treatment.
 * @param sizes - Corner sizes.
 * @param style - Corner treatment.
 * @returns Anchor shape builder.
 */
function createCoreBox(sizes: CornerSizes, style: CornerStyle): AnchorShapeBuilder {
	return (glyph) => cornerBoxPath({ box: CORE_BOX, frame: glyph.frame, sizes, style });
}

/**
 * Gives the deterministic tilt angle of an anchor position (shared by the outer and inner `tilted` shapes).
 * @param positionIndex - Anchor position index.
 * @returns Angle in degrees.
 */
function getTiltAngle(positionIndex: number): number {
	const HASH = hashIntegerPair(positionIndex, TILTED_SALT);

	return TILTED_ANGLES_IN_DEGREES[HASH % TILTED_ANGLES_IN_DEGREES.length] ?? 0;
}

/**
 * Lists the vertices of a square whose sides are notched by triangular teeth of deterministic depth.
 * @param options - Square options.
 * @param options.box - Square in local units.
 * @param options.maxDepth - Deepest notch.
 * @param options.minDepth - Shallowest notch.
 * @param options.seed - Variation seed.
 * @param options.teethPerSide - Number of notches per side.
 * @returns Vertices, clockwise.
 */
function getJaggedSquarePoints(options: {
	box: Box;
	maxDepth: number;
	minDepth: number;
	seed: number;
	teethPerSide: number;
}): readonly Point[] {
	const { box, maxDepth, minDepth, seed, teethPerSide } = options;
	const SIDE = box.right - box.left;
	const STEP = SIDE / teethPerSide;

	assertInvariant(SIDE > 0 && SIDE === box.bottom - box.top, "a jagged square needs a square box");
	assertInvariant(maxDepth < STEP && minDepth <= maxDepth, `notch depths ${minDepth}..${maxDepth} are invalid`);

	return CLOCKWISE_SIDES.flatMap(({ direction, normal, start }, sideIndex) => {
		const START_U = box.left + start[0] * SIDE;
		const START_V = box.top + start[1] * SIDE;

		return Array.from({ length: teethPerSide }, (_, toothIndex): readonly Point[] => {
			const DEPTH = hashToRange(hashIntegerPair(seed, sideIndex * teethPerSide + toothIndex), minDepth, maxDepth);
			const PEAK_DISTANCE = toothIndex * STEP;
			const VALLEY_DISTANCE = PEAK_DISTANCE + STEP / 2;

			return [
				[START_U + direction[0] * PEAK_DISTANCE, START_V + direction[1] * PEAK_DISTANCE],
				[
					START_U + direction[0] * VALLEY_DISTANCE + normal[0] * DEPTH,
					START_V + direction[1] * VALLEY_DISTANCE + normal[1] * DEPTH,
				],
			];
		}).flat();
	});
}

// ─── Outer shapes ───────────────────────────────────────────────────────────────

/**
 * Draws a ring whose outward corner is cut, the hole chamfer parallel to it.
 * @param glyph - Anchor glyph.
 * @returns Subpaths.
 */
function buildOuterCutCorner(glyph: AnchorGlyph): string {
	return ringPath({
		frame: glyph.frame,
		holeSizes: [OUTER_CHAMFER_SIZE + CHAMFER_HOLE_OFFSET, 0, 0, 0],
		outerSizes: [OUTER_CHAMFER_SIZE, 0, 0, 0],
		style: "cut",
	});
}

/**
 * Draws the frame as a ring between two concentric true circles: the 7×7 outline and a hole of
 * `CIRCLE_FRAME_HOLE_RADIUS`.
 * @param glyph - Anchor glyph.
 * @returns Outline and hole subpaths.
 */
function buildOuterCircle(glyph: AnchorGlyph): string {
	const OUTER_RADIUS = ANCHOR_SIZE / 2;
	const [centerU, centerV] = ANCHOR_CENTER;
	const HOLE_BOX: Box = {
		bottom: centerV + CIRCLE_FRAME_HOLE_RADIUS,
		left: centerU - CIRCLE_FRAME_HOLE_RADIUS,
		right: centerU + CIRCLE_FRAME_HOLE_RADIUS,
		top: centerV - CIRCLE_FRAME_HOLE_RADIUS,
	};

	return [
		cornerBoxPath({
			box: FRAME_OUTER_BOX,
			frame: glyph.frame,
			sizes: [OUTER_RADIUS, OUTER_RADIUS, OUTER_RADIUS, OUTER_RADIUS],
			style: "round",
		}),
		cornerBoxPath({
			box: HOLE_BOX,
			frame: glyph.frame,
			isHole: true,
			sizes: [CIRCLE_FRAME_HOLE_RADIUS, CIRCLE_FRAME_HOLE_RADIUS, CIRCLE_FRAME_HOLE_RADIUS, CIRCLE_FRAME_HOLE_RADIUS],
			style: "round",
		}),
	].join("");
}

/**
 * Draws the frame as 24 touching dots, one per ring module.
 * @param glyph - Anchor glyph.
 * @returns Subpaths.
 */
function buildOuterDotted(glyph: AnchorGlyph): string {
	return RING_MODULE_CENTERS.map((center) => circlePath({ center, frame: glyph.frame, radius: DOT_RADIUS })).join("");
}

/**
 * Draws the frame as three dashes per side.
 * @param glyph - Anchor glyph.
 * @returns Subpaths.
 */
function buildOuterDashed(glyph: AnchorGlyph): string {
	return DASH_BOXES.map((box) => rectanglePath(glyph.frame, box)).join("");
}

/**
 * Draws a thinner ring overlaid with one dot per ring module, so both ring edges ripple.
 * @param glyph - Anchor glyph.
 * @returns Subpaths.
 */
function buildOuterScalloped(glyph: AnchorGlyph): string {
	const BAND_OUTER: Box = {
		bottom: ANCHOR_SIZE - SCALLOPED_BAND_INSET,
		left: SCALLOPED_BAND_INSET,
		right: ANCHOR_SIZE - SCALLOPED_BAND_INSET,
		top: SCALLOPED_BAND_INSET,
	};

	const BAND_HOLE: Box = {
		bottom: ANCHOR_SIZE - 1 + SCALLOPED_BAND_INSET,
		left: 1 - SCALLOPED_BAND_INSET,
		right: ANCHOR_SIZE - 1 + SCALLOPED_BAND_INSET,
		top: 1 - SCALLOPED_BAND_INSET,
	};

	return [
		rectanglePath(glyph.frame, BAND_OUTER),
		rectanglePath(glyph.frame, BAND_HOLE, true),
		buildOuterDotted(glyph),
	].join("");
}

/**
 * Draws a ring whose outer edge is notched by shallow teeth of deterministic depth.
 * @param glyph - Anchor glyph.
 * @returns Subpaths.
 */
function buildOuterJagged(glyph: AnchorGlyph): string {
	const POINTS = getJaggedSquarePoints({
		box: FRAME_OUTER_BOX,
		maxDepth: 0.25,
		minDepth: 0.1,
		seed: hashIntegerPair(glyph.positionIndex, OUTER_JAGGED_SALT),
		teethPerSide: ANCHOR_SIZE,
	});

	return [polygonPath(glyph.frame, POINTS), rectanglePath(glyph.frame, FRAME_HOLE_BOX, true)].join("");
}

/**
 * Draws a ring whose four sides are tilted by a deterministic angle per anchor position, each side pivoting on the
 * point where it crosses the center row or column. The crossings stay exactly one module thick at the 7×7 edge
 * (the finder pattern ratio), the hole is a square rotated by half the angle (a full tilt brings its corners within
 * 1 module of the core), and the outline is clipped to the 7×7 area.
 * @param glyph - Anchor glyph.
 * @returns Subpaths.
 */
function buildOuterTilted(glyph: AnchorGlyph): string {
	const ANGLE_IN_DEGREES = getTiltAngle(glyph.positionIndex);
	const ANGLE_IN_RADIANS = (ANGLE_IN_DEGREES * Math.PI) / 180;
	const [middle] = ANCHOR_CENTER;
	// How far each tilted outer side drifts along the 7×7 edge between its pivot and the corner
	const SHIFT = middle * Math.tan(Math.abs(ANGLE_IN_RADIANS));

	assertInvariant(SHIFT > 0 && SHIFT < 1, `a tilt of ${ANGLE_IN_DEGREES}° must move the outline by 0 to 1 module`);

	const CLOCKWISE_TILT_OUTLINE: readonly Point[] = [
		[SHIFT, 0],
		[middle, 0],
		[ANCHOR_SIZE, SHIFT],
		[ANCHOR_SIZE, middle],
		[ANCHOR_SIZE - SHIFT, ANCHOR_SIZE],
		[middle, ANCHOR_SIZE],
		[0, ANCHOR_SIZE - SHIFT],
		[0, middle],
	];
	const OUTLINE =
		ANGLE_IN_DEGREES > 0
			? CLOCKWISE_TILT_OUTLINE
			: CLOCKWISE_TILT_OUTLINE.map(([u, v]): Point => [ANCHOR_SIZE - u, v]).reverse();
	const HOLE_HALF_SIDE = (middle - 1) * Math.cos(ANGLE_IN_RADIANS);

	return [
		polygonPath(glyph.frame, OUTLINE),
		polygonPath(glyph.frame, getRotatedSquarePoints(ANCHOR_CENTER, HOLE_HALF_SIDE, ANGLE_IN_DEGREES / 2), true),
	].join("");
}

// ─── Inner shapes ───────────────────────────────────────────────────────────────

/**
 * Draws the core as a 3×3 grid of touching dots over a square joining their centers, which fills the light gaps
 * between the dots so the core reads as one solid block.
 * @param glyph - Anchor glyph.
 * @returns Subpaths.
 */
function buildInnerDots(glyph: AnchorGlyph): string {
	const CENTERS_BOX: Box = {
		bottom: CORE_BOX.bottom - DOT_RADIUS,
		left: CORE_BOX.left + DOT_RADIUS,
		right: CORE_BOX.right - DOT_RADIUS,
		top: CORE_BOX.top + DOT_RADIUS,
	};

	const DOTS = Array.from({ length: 9 }, (_, index) =>
		circlePath({
			center: [CORE_BOX.left + (index % 3) + DOT_RADIUS, CORE_BOX.top + Math.floor(index / 3) + DOT_RADIUS],
			frame: glyph.frame,
			radius: DOT_RADIUS,
		}),
	);

	return [rectanglePath(glyph.frame, CENTERS_BOX), ...DOTS].join("");
}

/**
 * Draws four discs, one per core quadrant, joined by a central square and crossed by two round-ended bars that
 * span the core, so the center row and column stay a solid 3-module run.
 * @param glyph - Anchor glyph.
 * @returns Subpaths.
 */
function buildInnerClover(glyph: AnchorGlyph): string {
	const [centerU, centerV] = ANCHOR_CENTER;
	const NEAR = CORE_BOX.left + CLOVER_LEAF_RADIUS;
	const FAR = CORE_BOX.right - CLOVER_LEAF_RADIUS;
	const CENTERS: readonly Point[] = [
		[NEAR, NEAR],
		[FAR, NEAR],
		[FAR, FAR],
		[NEAR, FAR],
	];
	const BAR_SIZES: CornerSizes = [
		CLOVER_CROSS_HALF_WIDTH,
		CLOVER_CROSS_HALF_WIDTH,
		CLOVER_CROSS_HALF_WIDTH,
		CLOVER_CROSS_HALF_WIDTH,
	];
	const BARS: readonly Box[] = [
		{ ...CORE_BOX, bottom: centerV + CLOVER_CROSS_HALF_WIDTH, top: centerV - CLOVER_CROSS_HALF_WIDTH },
		{ ...CORE_BOX, left: centerU - CLOVER_CROSS_HALF_WIDTH, right: centerU + CLOVER_CROSS_HALF_WIDTH },
	];

	return [
		...CENTERS.map((center) => circlePath({ center, frame: glyph.frame, radius: CLOVER_LEAF_RADIUS })),
		rectanglePath(glyph.frame, { bottom: FAR, left: NEAR, right: FAR, top: NEAR }),
		...BARS.map((box) => cornerBoxPath({ box, frame: glyph.frame, sizes: BAR_SIZES, style: "round" })),
	].join("");
}

/**
 * Draws three parallel stadium-shaped pills spanning the core, joined by a bar across the center line so the core
 * reads as one solid 3-module run through the center.
 * @param glyph - Anchor glyph.
 * @param isVertical - Whether the pills stand upright.
 * @returns Subpaths.
 */
function buildInnerPills(glyph: AnchorGlyph, isVertical: boolean): string {
	const PILL_WIDTH = (2 * CORE_HALF_SIDE - 2 * PILL_GAP) / 3;
	const PILL_RADIUS = PILL_WIDTH / 2;
	const [centerU, centerV] = ANCHOR_CENTER;
	const PILLS = Array.from({ length: 3 }, (_, index) => {
		const START = CORE_BOX.left + index * (PILL_WIDTH + PILL_GAP);
		const END = START + PILL_WIDTH;
		const BOX: Box = isVertical
			? { bottom: CORE_BOX.bottom, left: START, right: END, top: CORE_BOX.top }
			: { bottom: END, left: CORE_BOX.left, right: CORE_BOX.right, top: START };

		return cornerBoxPath({
			box: BOX,
			frame: glyph.frame,
			sizes: [PILL_RADIUS, PILL_RADIUS, PILL_RADIUS, PILL_RADIUS],
			style: "round",
		});
	});

	const BRIDGE: Box = isVertical
		? {
				bottom: centerV + PILL_BRIDGE_HALF_SIZE,
				left: CORE_BOX.left + PILL_RADIUS,
				right: CORE_BOX.right - PILL_RADIUS,
				top: centerV - PILL_BRIDGE_HALF_SIZE,
			}
		: {
				bottom: CORE_BOX.bottom - PILL_RADIUS,
				left: centerU - PILL_BRIDGE_HALF_SIZE,
				right: centerU + PILL_BRIDGE_HALF_SIZE,
				top: CORE_BOX.top + PILL_RADIUS,
			};

	return [...PILLS, rectanglePath(glyph.frame, BRIDGE)].join("");
}

/**
 * Draws three upright pills.
 * @param glyph - Anchor glyph.
 * @returns Subpaths.
 */
function buildInnerVerticalPills(glyph: AnchorGlyph): string {
	return buildInnerPills(glyph, true);
}

/**
 * Draws three lying pills.
 * @param glyph - Anchor glyph.
 * @returns Subpaths.
 */
function buildInnerHorizontalPills(glyph: AnchorGlyph): string {
	return buildInnerPills(glyph, false);
}

/**
 * Draws the core with every side curving inward.
 * @param glyph - Anchor glyph.
 * @returns Subpath.
 */
function buildInnerPinched(glyph: AnchorGlyph): string {
	const { bottom, left, right, top } = CORE_BOX;
	const { frame } = glyph;
	const MIDDLE = ANCHOR_CENTER[0];

	return [
		`M${formatPoint(frame, [left, top])}`,
		`Q${formatPoint(frame, [MIDDLE, top + PINCH_CONTROL_DEPTH])} ${formatPoint(frame, [right, top])}`,
		`Q${formatPoint(frame, [right - PINCH_CONTROL_DEPTH, MIDDLE])} ${formatPoint(frame, [right, bottom])}`,
		`Q${formatPoint(frame, [MIDDLE, bottom - PINCH_CONTROL_DEPTH])} ${formatPoint(frame, [left, bottom])}`,
		`Q${formatPoint(frame, [left + PINCH_CONTROL_DEPTH, MIDDLE])} ${formatPoint(frame, [left, top])}`,
		"Z",
	].join("");
}

/**
 * Draws the core as a round disc touching the middle of each core side, made of four cubic quarter curves whose
 * handles are slightly longer than a true circle's, so the disc fills a little more of the core diagonals (where
 * angular frames leave a wide light gap).
 * @param glyph - Anchor glyph.
 * @returns Subpath.
 */
function buildInnerCircle(glyph: AnchorGlyph): string {
	return roundedDiscPath({
		center: ANCHOR_CENTER,
		frame: glyph.frame,
		handleRatio: INNER_CIRCLE_HANDLE_RATIO,
		radius: CORE_HALF_SIDE,
	});
}

/**
 * Draws the core as a true circle, concentric with the `circle` frame so the light gap stays 1 module all around.
 * @param glyph - Anchor glyph.
 * @returns Subpath.
 */
function buildInnerConcentricCircle(glyph: AnchorGlyph): string {
	return cornerBoxPath({
		box: CORE_BOX,
		frame: glyph.frame,
		sizes: [CORE_HALF_SIDE, CORE_HALF_SIDE, CORE_HALF_SIDE, CORE_HALF_SIDE],
		style: "round",
	});
}

/**
 * Gives the radius of the superellipse inscribed in the 3×3 core in a direction: half the core side on the axes,
 * longer toward the corners.
 * @param angleInRadians - Direction from the core center.
 * @returns Radius in modules.
 */
function getCoreSuperellipseRadius(angleInRadians: number): number {
	const DENOMINATOR =
		Math.abs(Math.cos(angleInRadians)) ** BURST_SUPERELLIPSE_EXPONENT +
		Math.abs(Math.sin(angleInRadians)) ** BURST_SUPERELLIPSE_EXPONENT;

	return CORE_HALF_SIDE / DENOMINATOR ** (1 / BURST_SUPERELLIPSE_EXPONENT);
}

/**
 * Draws a sixteen-spike burst whose tips touch a superellipse filling the core and whose valley depths vary
 * deterministically per anchor position.
 * @param glyph - Anchor glyph.
 * @returns Subpath.
 */
function buildInnerBurst(glyph: AnchorGlyph): string {
	const SEED = hashIntegerPair(glyph.positionIndex, BURST_SALT);
	const POINTS = getStarPoints({
		center: ANCHOR_CENTER,
		getInnerRadius: ({ angleInRadians, spikeIndex }) =>
			getCoreSuperellipseRadius(angleInRadians) *
			hashToRange(hashIntegerPair(SEED, spikeIndex), BURST_MIN_VALLEY_RATIO, BURST_MAX_VALLEY_RATIO),
		getOuterRadius: ({ angleInRadians }) => getCoreSuperellipseRadius(angleInRadians),
		spikeCount: BURST_SPIKE_COUNT,
	});

	return polygonPath(glyph.frame, POINTS);
}

/**
 * Draws the core with sides notched by teeth of deterministic depth.
 * @param glyph - Anchor glyph.
 * @returns Subpath.
 */
function buildInnerJagged(glyph: AnchorGlyph): string {
	const POINTS = getJaggedSquarePoints({
		box: CORE_BOX,
		maxDepth: 0.2,
		minDepth: 0.08,
		seed: hashIntegerPair(glyph.positionIndex, INNER_JAGGED_SALT),
		teethPerSide: 6,
	});

	return polygonPath(glyph.frame, POINTS);
}

/**
 * Draws the core as a square tilted by the same deterministic angle as the outer `tilted` frame.
 * @param glyph - Anchor glyph.
 * @returns Subpath.
 */
function buildInnerTilted(glyph: AnchorGlyph): string {
	const POINTS = getRotatedSquarePoints(ANCHOR_CENTER, INNER_TILTED_HALF_SIDE, getTiltAngle(glyph.positionIndex));

	return polygonPath(glyph.frame, POINTS);
}

// ─── Catalogs ───────────────────────────────────────────────────────────────────

/** Path builder of every outer frame shape; each stays a ring about 1 module thick inside the 7×7 area. */
const ANCHOR_OUTER_SHAPE_BUILDERS: Readonly<Record<AnchorsOuterShape, AnchorShapeBuilder>> = {
	bubble: createConcentricRing([2.5, 2.5, 0.5, 2.5], "round"),
	circle: buildOuterCircle,
	"cut-corner": buildOuterCutCorner,
	dashed: buildOuterDashed,
	dotted: buildOuterDotted,
	"extra-rounded": createConcentricRing([2.5, 2.5, 2.5, 2.5], "round"),
	jagged: buildOuterJagged,
	leaf: createConcentricRing([2.5, 0, 2.5, 0], "round"),
	"leaf-inverted": createConcentricRing([0, 2.5, 0, 2.5], "round"),
	rounded: createConcentricRing([1.5, 1.5, 1.5, 1.5], "round"),
	scalloped: buildOuterScalloped,
	"single-rounded-corner": createConcentricRing([2.5, 0, 0, 0], "round"),
	square: createConcentricRing([0, 0, 0, 0], "round"),
	squircle: createRing({ holeSizes: [2.5, 2.5, 2.5, 2.5], outerSizes: [3.5, 3.5, 3.5, 3.5], style: "smooth" }),
	tilted: buildOuterTilted,
};

/** Path builder of every inner core shape; each fits the 3×3 core. */
const ANCHOR_INNER_SHAPE_BUILDERS: Readonly<Record<AnchorsInnerShape, AnchorShapeBuilder>> = {
	burst: buildInnerBurst,
	circle: buildInnerCircle,
	clover: buildInnerClover,
	"cut-corner": createCoreBox([1, 0, 0, 0], "cut"),
	diagonal: createCoreBox([0, 0.9, 0, 0.9], "cut"),
	dots: buildInnerDots,
	"extra-rounded": createCoreBox([1, 1, 1, 1], "round"),
	"horizontal-pills": buildInnerHorizontalPills,
	jagged: buildInnerJagged,
	leaf: createCoreBox([1.25, 0, 1.25, 0], "round"),
	"leaf-inverted": createCoreBox([0, 1.25, 0, 1.25], "round"),
	pinched: buildInnerPinched,
	rounded: createCoreBox([0.5, 0.5, 0.5, 0.5], "round"),
	"single-rounded-corner": createCoreBox([1.5, 0, 0, 0], "round"),
	square: createCoreBox([0, 0, 0, 0], "round"),
	squircle: createCoreBox([1.5, 1.5, 1.5, 1.5], "smooth"),
	tilted: buildInnerTilted,
	"vertical-pills": buildInnerVerticalPills,
};

/**
 * Picks the inner core builder for a frame: inside the `circle` frame the `circle` core is a true circle, concentric
 * with the frame; every other pair uses the catalog.
 * @param options - Shape pair.
 * @param options.innerShape - Inner core shape.
 * @param options.outerShape - Outer frame shape.
 * @returns Inner core builder.
 */
function getInnerShapeBuilder(options: {
	innerShape: AnchorsInnerShape;
	outerShape: AnchorsOuterShape;
}): AnchorShapeBuilder {
	const { innerShape, outerShape } = options;

	if (innerShape === "circle" && outerShape === "circle") return buildInnerConcentricCircle;

	return ANCHOR_INNER_SHAPE_BUILDERS[innerShape];
}

// ─── Warnings ───────────────────────────────────────────────────────────────────

/**
 * Warns about anchor shape pairs that scanners struggle to locate: the round `circle` frame leaves too little light
 * around any core but the `circle` one.
 * @param options - Warning options.
 * @param options.innerShape - Inner core shape.
 * @param options.outerShape - Outer frame shape.
 * @returns Human-readable warnings, empty when the pair scans reliably.
 */
function getAnchorShapeWarnings(options: {
	innerShape: AnchorsInnerShape;
	outerShape: AnchorsOuterShape;
}): readonly string[] {
	const { innerShape, outerShape } = options;

	if (outerShape !== "circle" || innerShape === "circle") return [];

	return [
		'anchorsOuterShape "circle" only scans reliably with anchorsInnerShape "circle": the QR code may not scan. Use anchorsInnerShape "circle" or another anchorsOuterShape.',
	];
}

export type { AnchorGlyph, AnchorShapeBuilder };

export { ANCHOR_OUTER_SHAPE_BUILDERS, ANCHOR_SIZE, getAnchorShapeWarnings, getInnerShapeBuilder };
