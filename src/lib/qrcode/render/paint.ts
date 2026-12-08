import type { Gradient } from "#lib/qrcode/types.js";

import { escapeXml } from "./escape.js";
import { formatNumber } from "./path.js";
import { hashString } from "./hash.js";

// ─── Types ──────────────────────────────────────────────────────────────────────

/** How a layer is painted: one color, or a gradient spanning the whole QR code area. */
type Fill = { color: string; type: "solid" } | { gradient: Gradient; type: "gradient" };

/** Value of a `fill` attribute, plus the `<defs>` entry it references when it is a gradient. */
interface Paint {
	definition?: GradientDefinition;
	/** Escaped `fill` attribute value. */
	value: string;
}

interface GradientDefinition {
	id: string;
	markup: string;
}

/** Pixel size of the QR code area the gradients span. */
interface PaintArea {
	height: number;
	width: number;
}

// ─── Constants ──────────────────────────────────────────────────────────────────

const MIN_COLOR_STOPS = 2;
/** Upper bound on consumer-supplied color stops (bounded loops over untrusted input). */
const MAX_COLOR_STOPS = 100;
const MAX_OFFSET_IN_PERCENT = 100;

// ─── Validation ─────────────────────────────────────────────────────────────────

/**
 * Tells whether a value is a non-null object.
 * @param value - Candidate.
 * @returns Whether `value` can be read as a record.
 */
function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
	return typeof value === "object" && value != null;
}

/**
 * Rejects a color that is not a string.
 * @param color - Candidate color.
 * @param label - Name of the value in error messages.
 * @throws {Error} When `color` is not a string.
 */
function validateColor(color: unknown, label: string): void {
	if (typeof color !== "string") throw new Error(`${label} must be a color string, received ${typeof color}`);
}

/**
 * Rejects malformed gradients from untyped consumers.
 * @param gradient - Candidate gradient.
 * @param label - Name of the value in error messages.
 * @throws {Error} When the type is not "linear" or "radial", there are fewer than 2 or more than 100 color stops,
 * a stop offset is not a finite number from 0 to 100, a stop color is not a string, or the rotation is not finite.
 */
function validateGradient(gradient: unknown, label: string): asserts gradient is Gradient {
	if (!isRecord(gradient)) throw new Error(`${label} must be a gradient object`);

	if (gradient.type !== "linear" && gradient.type !== "radial") {
		throw new Error(`${label} type must be "linear" or "radial", received "${String(gradient.type)}"`);
	}

	const ROTATION: unknown = gradient.rotationInDegrees;

	if (ROTATION != null && (typeof ROTATION !== "number" || !Number.isFinite(ROTATION))) {
		const RECEIVED = typeof ROTATION === "number" ? String(ROTATION) : typeof ROTATION;

		throw new Error(`${label} rotation must be a finite number of degrees, received ${RECEIVED}`);
	}

	const COLOR_STOPS: unknown = gradient.colorStops;

	if (!Array.isArray(COLOR_STOPS) || COLOR_STOPS.length < MIN_COLOR_STOPS) {
		throw new Error(`${label} needs at least ${MIN_COLOR_STOPS} color stops`);
	}

	if (COLOR_STOPS.length > MAX_COLOR_STOPS) {
		throw new Error(`${label} has ${COLOR_STOPS.length} color stops, more than the maximum of ${MAX_COLOR_STOPS}`);
	}

	COLOR_STOPS.forEach((colorStop: unknown, index) => {
		const STOP_LABEL = `${label} color stop ${index + 1}`;

		if (!isRecord(colorStop)) throw new Error(`${STOP_LABEL} must be an object`);

		const OFFSET: unknown = colorStop.offsetInPercent;
		const IS_VALID_OFFSET =
			typeof OFFSET === "number" && Number.isFinite(OFFSET) && OFFSET >= 0 && OFFSET <= MAX_OFFSET_IN_PERCENT;

		if (!IS_VALID_OFFSET) {
			throw new Error(`${STOP_LABEL} offset must be a number from 0 to 100, received ${String(OFFSET)}`);
		}

		validateColor(colorStop.color, `${STOP_LABEL} color`);
	});
}

/**
 * Rejects malformed fills from untyped consumers.
 * @param fill - Candidate fill.
 * @param label - Name of the value in error messages (e.g. "Modules fill").
 * @throws {Error} When `fill` is neither a solid fill with a color string nor a valid gradient fill.
 */
function validateFill(fill: unknown, label: string): asserts fill is Fill {
	if (!isRecord(fill)) throw new Error(`${label} must be an object`);

	if (fill.type === "solid") {
		validateColor(fill.color, `${label} color`);

		return;
	}

	if (fill.type === "gradient") {
		validateGradient(fill.gradient, `${label} gradient`);

		return;
	}

	throw new Error(`${label} type must be "solid" or "gradient", received "${String(fill.type)}"`);
}

// ─── Paint ──────────────────────────────────────────────────────────────────────

/**
 * Gives the attributes of a linear gradient whose axis, rotated around the area center, spans the whole area.
 * @param rotationInDegrees - Direction: 0 runs left to right, 90 top to bottom.
 * @param area - Area the gradient spans.
 * @returns Attribute list.
 */
function getLinearGradientAttributes(rotationInDegrees: number, area: PaintArea): string {
	const ANGLE_IN_RADIANS = (rotationInDegrees * Math.PI) / 180;
	const DIRECTION_X = Math.cos(ANGLE_IN_RADIANS);
	const DIRECTION_Y = Math.sin(ANGLE_IN_RADIANS);
	const HALF_LENGTH = (area.width * Math.abs(DIRECTION_X) + area.height * Math.abs(DIRECTION_Y)) / 2;

	return [
		'gradientUnits="userSpaceOnUse"',
		`x1="${formatNumber(area.width / 2 - DIRECTION_X * HALF_LENGTH)}"`,
		`y1="${formatNumber(area.height / 2 - DIRECTION_Y * HALF_LENGTH)}"`,
		`x2="${formatNumber(area.width / 2 + DIRECTION_X * HALF_LENGTH)}"`,
		`y2="${formatNumber(area.height / 2 + DIRECTION_Y * HALF_LENGTH)}"`,
	].join(" ");
}

/**
 * Gives the attributes of a radial gradient centered on the area and reaching its corners.
 * @param area - Area the gradient spans.
 * @returns Attribute list.
 */
function getRadialGradientAttributes(area: PaintArea): string {
	return [
		'gradientUnits="userSpaceOnUse"',
		`cx="${formatNumber(area.width / 2)}"`,
		`cy="${formatNumber(area.height / 2)}"`,
		`r="${formatNumber(Math.hypot(area.width, area.height) / 2)}"`,
	].join(" ");
}

/**
 * Builds the `<linearGradient>` / `<radialGradient>` element of a gradient, spanning the whole area in user
 * space so it runs continuously across modules and anchors. The id is `<idPrefix>-gradient-<hash>`, the hash
 * taken over the element itself: deterministic across server and client renders, and identical definitions may
 * share it harmlessly.
 * @param gradient - Validated gradient.
 * @param area - Area the gradient spans.
 * @param idPrefix - Validated prefix of the gradient id.
 * @returns Gradient id and markup.
 */
function buildGradientDefinition(gradient: Gradient, area: PaintArea, idPrefix: string): GradientDefinition {
	const STOPS = gradient.colorStops
		.map(
			(colorStop) =>
				`<stop offset="${formatNumber(colorStop.offsetInPercent)}%" stop-color="${escapeXml(colorStop.color)}"/>`,
		)
		.join("");
	const IS_LINEAR = gradient.type === "linear";
	const TAG = IS_LINEAR ? "linearGradient" : "radialGradient";
	const ATTRIBUTES = IS_LINEAR
		? getLinearGradientAttributes(gradient.rotationInDegrees ?? 0, area)
		: getRadialGradientAttributes(area);
	const ID = `${idPrefix}-gradient-${hashString(`${TAG} ${ATTRIBUTES}>${STOPS}`)}`;

	return { id: ID, markup: `<${TAG} id="${ID}" ${ATTRIBUTES}>${STOPS}</${TAG}>` };
}

/**
 * Resolves a validated fill to a `fill` attribute value and, for gradients, the definition it references.
 * @param fill - Validated fill.
 * @param area - Area gradients span.
 * @param idPrefix - Validated prefix of gradient ids.
 * @returns Paint.
 */
function resolvePaint(fill: Fill, area: PaintArea, idPrefix: string): Paint {
	if (fill.type === "solid") return { value: escapeXml(fill.color) };

	const DEFINITION = buildGradientDefinition(fill.gradient, area, idPrefix);

	return { definition: DEFINITION, value: `url(#${DEFINITION.id})` };
}

export type { Fill, Paint, PaintArea };

export { resolvePaint, validateFill };
