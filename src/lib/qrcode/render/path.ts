import { assertInvariant } from "#lib/qrcode/invariant.js";

// ─── Types ──────────────────────────────────────────────────────────────────────

/**
 * Maps local shape coordinates to SVG pixels. Shapes are designed in local units (one module cell = 0..1, one
 * anchor = 0..7) and mirrored per axis inside `span`, so every coordinate is absolute and every gradient using
 * `userSpaceOnUse` stays continuous (no SVG `transform` involved).
 */
interface Frame {
	isMirroredX: boolean;
	isMirroredY: boolean;
	/** Pixel position of the local origin before mirroring. */
	originX: number;
	originY: number;
	/** Local extent mirrored around (`u` becomes `span - u` on a mirrored axis). */
	span: number;
	/** Pixels per local unit. */
	unitHeight: number;
	unitWidth: number;
}

/** Axis-aligned box in local units. */
interface Box {
	bottom: number;
	left: number;
	right: number;
	top: number;
}

/** Point in local units. */
type Point = readonly [u: number, v: number];

/** How a corner of a box is drawn: circular arc, straight chamfer, or a cubic curve pulled to the corner. */
type CornerStyle = "cut" | "round" | "smooth";

/** Corner sizes in local units, clockwise from the top-left corner; 0 keeps the corner sharp. */
type CornerSizes = readonly [topLeft: number, topRight: number, bottomRight: number, bottomLeft: number];

interface Corner {
	corner: Point;
	/** Where the clockwise outline reaches the corner treatment. */
	entry: Point;
	/** Where the clockwise outline leaves the corner treatment. */
	exit: Point;
	size: number;
}

/** A star vertex whose radius is requested: a spike tip or the valley after it. */
interface StarVertex {
	/** Direction of the vertex from the star center (0 points right, clockwise on screen). */
	angleInRadians: number;
	spikeIndex: number;
}

// ─── Constants ──────────────────────────────────────────────────────────────────

const DECIMAL_FACTOR = 100;
const GEOMETRY_TOLERANCE = 1e-9;

// ─── Formatting ─────────────────────────────────────────────────────────────────

/**
 * Formats a coordinate with at most two decimals, never as `-0`.
 * @param value - Coordinate in pixels.
 * @returns Shortest decimal representation.
 * @throws {Error} When `value` is not finite.
 */
function formatNumber(value: number): string {
	assertInvariant(Number.isFinite(value), "every coordinate must be finite");

	return String(Math.round(value * DECIMAL_FACTOR) / DECIMAL_FACTOR + 0);
}

/**
 * Converts a local horizontal coordinate to pixels.
 * @param frame - Coordinate frame.
 * @param u - Local horizontal coordinate.
 * @returns Pixel x coordinate.
 */
function toPixelX(frame: Frame, u: number): number {
	return frame.originX + (frame.isMirroredX ? frame.span - u : u) * frame.unitWidth;
}

/**
 * Converts a local vertical coordinate to pixels.
 * @param frame - Coordinate frame.
 * @param v - Local vertical coordinate.
 * @returns Pixel y coordinate.
 */
function toPixelY(frame: Frame, v: number): number {
	return frame.originY + (frame.isMirroredY ? frame.span - v : v) * frame.unitHeight;
}

/**
 * Formats a local point as an SVG `x,y` pair in pixels.
 * @param frame - Coordinate frame.
 * @param point - Local point.
 * @returns `x,y`.
 */
function formatPoint(frame: Frame, point: Point): string {
	return `${formatNumber(toPixelX(frame, point[0]))},${formatNumber(toPixelY(frame, point[1]))}`;
}

// ─── Commands ───────────────────────────────────────────────────────────────────

/**
 * Builds an absolute elliptical arc command (one local unit maps to `unitWidth` × `unitHeight`, so circles
 * become ellipses on non-square cells).
 * @param options - Arc options.
 * @param options.frame - Coordinate frame.
 * @param options.isClockwise - Whether the arc turns clockwise on screen before mirroring.
 * @param options.radius - Radius in local units.
 * @param options.to - End point.
 * @returns SVG `A` command.
 */
function arcTo(options: { frame: Frame; isClockwise: boolean; radius: number; to: Point }): string {
	const { frame, isClockwise, radius, to } = options;
	const IS_ORIENTATION_FLIPPED = frame.isMirroredX !== frame.isMirroredY;
	const SWEEP_FLAG = isClockwise === IS_ORIENTATION_FLIPPED ? 0 : 1;

	return `A${formatNumber(radius * frame.unitWidth)},${formatNumber(radius * frame.unitHeight)} 0 0 ${SWEEP_FLAG} ${formatPoint(frame, to)}`;
}

// ─── Shapes ─────────────────────────────────────────────────────────────────────
// Filled outlines run clockwise and holes counterclockwise, so overlapping outlines of one path merge under the
// default `nonzero` fill rule and holes stay open. Mirroring flips both alike, which preserves that relation.

/**
 * Builds an axis-aligned rectangle.
 * @param frame - Coordinate frame.
 * @param box - Rectangle in local units.
 * @param isHole - Draw counterclockwise to punch a hole into an enclosing outline.
 * @returns Closed subpath.
 */
function rectanglePath(frame: Frame, box: Box, isHole = false): string {
	const POINTS: readonly Point[] = [
		[box.left, box.top],
		[box.right, box.top],
		[box.right, box.bottom],
		[box.left, box.bottom],
	];

	return polygonPath(frame, POINTS, isHole);
}

/**
 * Builds a polygon from points listed clockwise.
 * @param frame - Coordinate frame.
 * @param points - Vertices, clockwise on screen, at least three.
 * @param isHole - Draw counterclockwise to punch a hole into an enclosing outline.
 * @returns Closed subpath.
 */
function polygonPath(frame: Frame, points: readonly Point[], isHole = false): string {
	assertInvariant(points.length >= 3, "a polygon needs at least 3 points");

	const ORDERED_POINTS = isHole ? [...points].reverse() : points;

	return `M${ORDERED_POINTS.map((point) => formatPoint(frame, point)).join("L")}Z`;
}

/**
 * Builds a circle (an ellipse on non-square cells) from two half arcs.
 * @param options - Circle options.
 * @param options.center - Center in local units.
 * @param options.frame - Coordinate frame.
 * @param options.isHole - Draw counterclockwise to punch a hole into an enclosing outline.
 * @param options.radius - Radius in local units.
 * @returns Closed subpath.
 */
function circlePath(options: { center: Point; frame: Frame; isHole?: boolean; radius: number }): string {
	const { center, frame, radius } = options;
	const IS_CLOCKWISE = options.isHole !== true;

	assertInvariant(radius > 0, "a circle radius must be positive");

	const LEFT_POINT: Point = [center[0] - radius, center[1]];
	const RIGHT_POINT: Point = [center[0] + radius, center[1]];

	return [
		`M${formatPoint(frame, LEFT_POINT)}`,
		arcTo({ frame, isClockwise: IS_CLOCKWISE, radius, to: RIGHT_POINT }),
		arcTo({ frame, isClockwise: IS_CLOCKWISE, radius, to: LEFT_POINT }),
		"Z",
	].join("");
}

/**
 * Builds a round disc from four cubic quarter curves touching the top, right, bottom and left of its bounding square.
 * A handle ratio of about 0.552 draws a circle; longer handles bulge the curve toward the square corners.
 * @param options - Disc options.
 * @param options.center - Center in local units.
 * @param options.frame - Coordinate frame.
 * @param options.handleRatio - Handle length as a share of the radius, from 0 (diamond) to 1 (corner-pulled squircle).
 * @param options.radius - Distance from the center to each side of the bounding square, in local units.
 * @returns Closed subpath, clockwise.
 */
function roundedDiscPath(options: { center: Point; frame: Frame; handleRatio: number; radius: number }): string {
	const { center, frame, handleRatio, radius } = options;

	assertInvariant(radius > 0, "a disc radius must be positive");
	assertInvariant(handleRatio >= 0 && handleRatio <= 1, `a disc handle ratio must be 0..1, received ${handleRatio}`);

	const HANDLE = radius * handleRatio;
	// The top-right quarter as offsets from the center (first handle, second handle, end); the others turn it by 90°
	const FIRST_QUARTER: readonly Point[] = [
		[HANDLE, -radius],
		[radius, -HANDLE],
		[radius, 0],
	];
	const QUARTER_TURNS: readonly ((offset: Point) => Point)[] = [
		([u, v]) => [u, v],
		([u, v]) => [-v, u],
		([u, v]) => [-u, -v],
		([u, v]) => [v, -u],
	];
	const toPixelPoint = ([offsetU, offsetV]: Point) => formatPoint(frame, [center[0] + offsetU, center[1] + offsetV]);

	return [
		`M${toPixelPoint([0, -radius])}`,
		...QUARTER_TURNS.map((turn) => `C${FIRST_QUARTER.map((offset) => toPixelPoint(turn(offset))).join(" ")}`),
		"Z",
	].join("");
}

/**
 * Lists the four corners of a box clockwise from the top-left one, with their treatment entry and exit points.
 * @param box - Box in local units.
 * @param sizes - Corner sizes.
 * @returns Corners in clockwise order.
 */
function getCorners(box: Box, sizes: CornerSizes): readonly [Corner, Corner, Corner, Corner] {
	const { bottom, left, right, top } = box;
	const [TOP_LEFT, TOP_RIGHT, BOTTOM_RIGHT, BOTTOM_LEFT] = sizes;

	return [
		{ corner: [left, top], entry: [left, top + TOP_LEFT], exit: [left + TOP_LEFT, top], size: TOP_LEFT },
		{ corner: [right, top], entry: [right - TOP_RIGHT, top], exit: [right, top + TOP_RIGHT], size: TOP_RIGHT },
		{
			corner: [right, bottom],
			entry: [right, bottom - BOTTOM_RIGHT],
			exit: [right - BOTTOM_RIGHT, bottom],
			size: BOTTOM_RIGHT,
		},
		{
			corner: [left, bottom],
			entry: [left + BOTTOM_LEFT, bottom],
			exit: [left, bottom - BOTTOM_LEFT],
			size: BOTTOM_LEFT,
		},
	];
}

/**
 * Builds a box whose corners are rounded, cut or smoothed independently.
 * @param options - Shape options.
 * @param options.box - Box in local units.
 * @param options.frame - Coordinate frame.
 * @param options.isHole - Draw counterclockwise to punch a hole into an enclosing outline.
 * @param options.sizes - Corner sizes; the two sizes on one side never exceed that side.
 * @param options.style - Corner treatment.
 * @returns Closed subpath.
 */
function cornerBoxPath(options: {
	box: Box;
	frame: Frame;
	isHole?: boolean;
	sizes: CornerSizes;
	style: CornerStyle;
}): string {
	const { box, frame, sizes, style } = options;
	const IS_HOLE = options.isHole === true;
	const WIDTH = box.right - box.left;
	const HEIGHT = box.bottom - box.top;
	const [TOP_LEFT, TOP_RIGHT, BOTTOM_RIGHT, BOTTOM_LEFT] = sizes;

	assertInvariant(WIDTH > 0 && HEIGHT > 0, "a corner box must have a positive area");
	assertInvariant(
		sizes.every((size) => size >= 0) &&
			TOP_LEFT + TOP_RIGHT <= WIDTH + GEOMETRY_TOLERANCE &&
			BOTTOM_LEFT + BOTTOM_RIGHT <= WIDTH + GEOMETRY_TOLERANCE &&
			TOP_LEFT + BOTTOM_LEFT <= HEIGHT + GEOMETRY_TOLERANCE &&
			TOP_RIGHT + BOTTOM_RIGHT <= HEIGHT + GEOMETRY_TOLERANCE,
		"corner sizes must be non-negative and fit the box sides",
	);

	const [TOP_LEFT_CORNER, TOP_RIGHT_CORNER, BOTTOM_RIGHT_CORNER, BOTTOM_LEFT_CORNER] = getCorners(box, sizes);
	const SEQUENCE = IS_HOLE
		? [TOP_LEFT_CORNER, BOTTOM_LEFT_CORNER, BOTTOM_RIGHT_CORNER, TOP_RIGHT_CORNER]
		: [TOP_RIGHT_CORNER, BOTTOM_RIGHT_CORNER, BOTTOM_LEFT_CORNER, TOP_LEFT_CORNER];
	const COMMANDS = SEQUENCE.flatMap((corner) => {
		const FROM = IS_HOLE ? corner.exit : corner.entry;
		const TO = IS_HOLE ? corner.entry : corner.exit;
		const LINE = `L${formatPoint(frame, FROM)}`;

		if (corner.size <= 0) return [LINE];

		if (style === "round") return [LINE, arcTo({ frame, isClockwise: !IS_HOLE, radius: corner.size, to: TO })];

		if (style === "cut") return [LINE, `L${formatPoint(frame, TO)}`];

		const CONTROL = formatPoint(frame, corner.corner);

		return [LINE, `C${CONTROL} ${CONTROL} ${formatPoint(frame, TO)}`];
	});

	return `M${formatPoint(frame, TOP_LEFT_CORNER.exit)}${COMMANDS.join("")}Z`;
}

/**
 * Rotates a point around a center.
 * @param point - Point to rotate.
 * @param center - Rotation center.
 * @param angleInDegrees - Clockwise angle on screen.
 * @returns Rotated point.
 */
function rotatePoint(point: Point, center: Point, angleInDegrees: number): Point {
	const ANGLE_IN_RADIANS = (angleInDegrees * Math.PI) / 180;
	const COSINE = Math.cos(ANGLE_IN_RADIANS);
	const SINE = Math.sin(ANGLE_IN_RADIANS);
	const DELTA_U = point[0] - center[0];
	const DELTA_V = point[1] - center[1];

	return [center[0] + DELTA_U * COSINE - DELTA_V * SINE, center[1] + DELTA_U * SINE + DELTA_V * COSINE];
}

/**
 * Lists the vertices of a square rotated around its center, clockwise.
 * @param center - Square center.
 * @param halfSide - Half the side length.
 * @param angleInDegrees - Clockwise rotation on screen.
 * @returns Four vertices.
 */
function getRotatedSquarePoints(center: Point, halfSide: number, angleInDegrees: number): readonly Point[] {
	const CORNER_OFFSETS = [
		[-1, -1],
		[1, -1],
		[1, 1],
		[-1, 1],
	] as const;

	return CORNER_OFFSETS.map(([offsetU, offsetV]) =>
		rotatePoint([center[0] + offsetU * halfSide, center[1] + offsetV * halfSide], center, angleInDegrees),
	);
}

/**
 * Lists the vertices of a star polygon, clockwise from the top.
 * @param options - Star options.
 * @param options.center - Star center.
 * @param options.getInnerRadius - Radius of the valley after each spike, by spike index and valley angle.
 * @param options.getOuterRadius - Radius of each spike tip, by spike index and tip angle.
 * @param options.spikeCount - Number of spikes, at least 3.
 * @returns `spikeCount * 2` vertices.
 */
function getStarPoints(options: {
	center: Point;
	getInnerRadius: (vertex: StarVertex) => number;
	getOuterRadius: (vertex: StarVertex) => number;
	spikeCount: number;
}): readonly Point[] {
	const { center, getInnerRadius, getOuterRadius, spikeCount } = options;

	assertInvariant(Number.isInteger(spikeCount) && spikeCount >= 3, `a star needs 3+ spikes, received ${spikeCount}`);

	return Array.from({ length: spikeCount * 2 }, (_, vertexIndex) => {
		const ANGLE_IN_RADIANS = -Math.PI / 2 + (vertexIndex * Math.PI) / spikeCount;
		const VERTEX: StarVertex = { angleInRadians: ANGLE_IN_RADIANS, spikeIndex: Math.floor(vertexIndex / 2) };
		const RADIUS = vertexIndex % 2 === 0 ? getOuterRadius(VERTEX) : getInnerRadius(VERTEX);

		assertInvariant(Number.isFinite(RADIUS) && RADIUS > 0, `star vertex ${vertexIndex} has radius ${RADIUS}`);

		return [center[0] + RADIUS * Math.cos(ANGLE_IN_RADIANS), center[1] + RADIUS * Math.sin(ANGLE_IN_RADIANS)];
	});
}

export type { Box, CornerSizes, CornerStyle, Frame, Point };

export {
	circlePath,
	cornerBoxPath,
	formatNumber,
	formatPoint,
	getRotatedSquarePoints,
	getStarPoints,
	polygonPath,
	rectanglePath,
	roundedDiscPath,
};
