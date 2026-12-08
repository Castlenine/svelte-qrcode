import type { ErrorCorrectionLevel } from "$lib/qrcode/types.js";

import { assertInvariant } from "$lib/qrcode/invariant.js";
import { isFinderPatternModule } from "$lib/qrcode/encoder/encode.js";

import { escapeXml } from "./escape.js";
import { formatNumber } from "./path.js";

// ─── Types ──────────────────────────────────────────────────────────────────────

/** Logo drawn centered over the QR code. */
interface RenderLogo {
	/** Already resolved color of the rectangle behind the logo. */
	backgroundColor: string;
	/** Image as a `data:image/…` URL; any other scheme is rejected. */
	dataUrl: string;
	/** Logo height relative to the QR code height, from 0 to 100. */
	heightInPercent: number;
	/** Space between the logo and the edge of its background rectangle, in modules. */
	paddingInModules: number;
	/** Remove the modules behind the logo: those whose cell intersects its background rectangle (never the anchors). */
	shouldRemoveModulesBehindLogo: boolean;
	/** Logo width relative to the QR code width, from 0 to 100. */
	widthInPercent: number;
}

interface PixelRect {
	height: number;
	width: number;
	x: number;
	y: number;
}

/** Inclusive range of module indexes along one axis; empty when `first > last`. */
interface ModuleRange {
	first: number;
	last: number;
}

interface LogoLayout {
	backgroundRect: PixelRect;
	/** Columns whose cells intersect the background rectangle. */
	coveredColumns: ModuleRange;
	/** Rows whose cells intersect the background rectangle. */
	coveredRows: ModuleRange;
	imageRect: PixelRect;
}

interface LogoLayoutOptions {
	height: number;
	logo: RenderLogo;
	paddingInModules: number;
	/** Symbol side length in modules. */
	size: number;
	width: number;
}

// ─── Constants ──────────────────────────────────────────────────────────────────

const DATA_IMAGE_URL_PREFIX = "data:image/";
const PERCENT = 100;
const GEOMETRY_TOLERANCE = 1e-9;
const FINDER_PATTERN_MODULE_COUNT = 3 * 7 * 7;

/** Largest share of the non-finder modules a logo may cover: half the nominal recovery capacity of each level. */
const SAFE_LOGO_COVERAGE_IN_PERCENT_BY_LEVEL: Readonly<Record<ErrorCorrectionLevel, number>> = {
	H: 15,
	L: 3.5,
	M: 7.5,
	Q: 12.5,
};

// ─── Validation ─────────────────────────────────────────────────────────────────

/**
 * Tells whether a value is a finite, non-negative number.
 * @param value - Candidate.
 * @returns Whether `value` is a number from 0 to infinity (excluded).
 */
function isNonNegativeFiniteNumber(value: unknown): value is number {
	return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

/**
 * Rejects malformed logos from untyped consumers. The data URL check is a trust boundary: only inline images may
 * reach the `<image href>` attribute.
 * @param logo - Candidate logo.
 * @throws {Error} When the data URL does not start with "data:image/", a logo size or the padding is not a
 * finite, non-negative number, or the background color is not a string.
 */
function validateLogo(logo: unknown): asserts logo is RenderLogo {
	if (typeof logo !== "object" || logo == null) throw new Error("Logo must be an object");

	const { backgroundColor, dataUrl, heightInPercent, paddingInModules, widthInPercent } = logo as Readonly<
		Record<keyof RenderLogo, unknown>
	>;
	const IS_DATA_IMAGE_URL =
		typeof dataUrl === "string" &&
		dataUrl.slice(0, DATA_IMAGE_URL_PREFIX.length).toLowerCase() === DATA_IMAGE_URL_PREFIX;

	if (!IS_DATA_IMAGE_URL) throw new Error(`Logo must be a "${DATA_IMAGE_URL_PREFIX}…" data URL`);

	if (!isNonNegativeFiniteNumber(widthInPercent) || !isNonNegativeFiniteNumber(heightInPercent)) {
		throw new Error(
			`Logo width and height must be finite, non-negative percentages, received ${String(widthInPercent)} and ${String(heightInPercent)}`,
		);
	}

	if (!isNonNegativeFiniteNumber(paddingInModules)) {
		throw new Error(
			`Logo padding must be a finite, non-negative number of modules, received ${String(paddingInModules)}`,
		);
	}

	if (typeof backgroundColor !== "string") {
		throw new Error(`Logo background color must be a color string, received ${typeof backgroundColor}`);
	}
}

// ─── Layout ─────────────────────────────────────────────────────────────────────

/**
 * Converts a logo dimension to whole modules with the parity of the symbol size, so the logo stays centered on
 * the module grid.
 * @param sizeInPercent - Logo dimension relative to the QR code dimension.
 * @param cellCount - Cells along that dimension, padding included.
 * @param size - Symbol side length in modules.
 * @returns Logo dimension in modules.
 */
function toCenteredModuleCount(sizeInPercent: number, cellCount: number, size: number): number {
	const MODULE_COUNT = Math.ceil((sizeInPercent / PERCENT) * cellCount - GEOMETRY_TOLERANCE);

	return MODULE_COUNT % 2 === size % 2 ? MODULE_COUNT : MODULE_COUNT + 1;
}

/**
 * Lists the module indexes whose cells intersect an interval with a positive length.
 * @param start - Interval start, in modules from the symbol edge.
 * @param end - Interval end, in modules from the symbol edge.
 * @param size - Symbol side length in modules.
 * @returns Inclusive range clipped to the symbol.
 */
function getCoveredRange(start: number, end: number, size: number): ModuleRange {
	return {
		first: Math.max(0, Math.floor(start + GEOMETRY_TOLERANCE)),
		last: Math.min(size - 1, Math.ceil(end - GEOMETRY_TOLERANCE) - 1),
	};
}

/**
 * Computes where the logo, its background rectangle and the covered modules lie. Logo dimensions snap up to
 * whole modules, keeping the symbol parity, and are centered on the QR code.
 * @param options - Layout options.
 * @returns Logo layout.
 */
function computeLogoLayout(options: LogoLayoutOptions): LogoLayout {
	const { height, logo, paddingInModules, size, width } = options;
	const CELL_COUNT = size + 2 * paddingInModules;
	const MODULE_WIDTH = width / CELL_COUNT;
	const MODULE_HEIGHT = height / CELL_COUNT;
	const LOGO_COLUMNS = toCenteredModuleCount(logo.widthInPercent, CELL_COUNT, size);
	const LOGO_ROWS = toCenteredModuleCount(logo.heightInPercent, CELL_COUNT, size);
	const HALF_BACKGROUND_COLUMNS = LOGO_COLUMNS / 2 + logo.paddingInModules;
	const HALF_BACKGROUND_ROWS = LOGO_ROWS / 2 + logo.paddingInModules;

	assertInvariant(LOGO_COLUMNS % 2 === size % 2 && LOGO_ROWS % 2 === size % 2, "logo must keep the symbol parity");

	return {
		backgroundRect: {
			height: 2 * HALF_BACKGROUND_ROWS * MODULE_HEIGHT,
			width: 2 * HALF_BACKGROUND_COLUMNS * MODULE_WIDTH,
			x: width / 2 - HALF_BACKGROUND_COLUMNS * MODULE_WIDTH,
			y: height / 2 - HALF_BACKGROUND_ROWS * MODULE_HEIGHT,
		},
		coveredColumns: getCoveredRange(size / 2 - HALF_BACKGROUND_COLUMNS, size / 2 + HALF_BACKGROUND_COLUMNS, size),
		coveredRows: getCoveredRange(size / 2 - HALF_BACKGROUND_ROWS, size / 2 + HALF_BACKGROUND_ROWS, size),
		imageRect: {
			height: LOGO_ROWS * MODULE_HEIGHT,
			width: LOGO_COLUMNS * MODULE_WIDTH,
			x: width / 2 - (LOGO_COLUMNS * MODULE_WIDTH) / 2,
			y: height / 2 - (LOGO_ROWS * MODULE_HEIGHT) / 2,
		},
	};
}

/**
 * Tells whether a module's cell intersects the logo background rectangle.
 * @param layout - Logo layout.
 * @param row - Module row.
 * @param column - Module column.
 * @returns Whether the module is covered.
 */
function isModuleCoveredByLogo(layout: LogoLayout, row: number, column: number): boolean {
	const { coveredColumns, coveredRows } = layout;

	return (
		row >= coveredRows.first &&
		row <= coveredRows.last &&
		column >= coveredColumns.first &&
		column <= coveredColumns.last
	);
}

// ─── Warnings ───────────────────────────────────────────────────────────────────

/**
 * Warns when the logo may make the QR code unscannable: it covers more than half the recovery capacity of the
 * error correction level, or it overlaps a finder pattern.
 * @param options - Warning options.
 * @param options.errorCorrectionLevel - Error correction level of the symbol.
 * @param options.layout - Logo layout.
 * @param options.size - Symbol side length in modules.
 * @returns Human-readable warnings, empty when the logo looks safe.
 */
function getLogoWarnings(options: {
	errorCorrectionLevel: ErrorCorrectionLevel;
	layout: LogoLayout;
	size: number;
}): readonly string[] {
	const { errorCorrectionLevel, layout, size } = options;
	const { coveredColumns, coveredRows } = layout;
	const ROW_COUNT = Math.max(0, coveredRows.last - coveredRows.first + 1);
	const COLUMN_COUNT = Math.max(0, coveredColumns.last - coveredColumns.first + 1);

	assertInvariant(ROW_COUNT <= size && COLUMN_COUNT <= size, "covered ranges must stay inside the symbol");

	const COVERED_FINDER_MODULE_COUNT = Array.from({ length: ROW_COUNT * COLUMN_COUNT }).filter((_, index) =>
		isFinderPatternModule(
			coveredRows.first + Math.floor(index / COLUMN_COUNT),
			coveredColumns.first + (index % COLUMN_COUNT),
			size,
		),
	).length;
	const COVERED_SHARE_IN_PERCENT =
		((ROW_COUNT * COLUMN_COUNT - COVERED_FINDER_MODULE_COUNT) * PERCENT) / (size * size - FINDER_PATTERN_MODULE_COUNT);
	const SAFE_SHARE_IN_PERCENT = SAFE_LOGO_COVERAGE_IN_PERCENT_BY_LEVEL[errorCorrectionLevel];
	const WARNINGS: string[] = [];

	if (COVERED_SHARE_IN_PERCENT > SAFE_SHARE_IN_PERCENT) {
		WARNINGS.push(
			`The logo covers ${COVERED_SHARE_IN_PERCENT.toFixed(1)}% of the modules, more than the ${SAFE_SHARE_IN_PERCENT}% that error correction level ${errorCorrectionLevel} recovers safely: the QR code may not scan. Use a smaller logo or a higher error correction level.`,
		);
	}

	if (COVERED_FINDER_MODULE_COUNT > 0) {
		WARNINGS.push("The logo overlaps a finder pattern (anchor): the QR code may not scan. Use a smaller logo.");
	}

	return WARNINGS;
}

// ─── Markup ─────────────────────────────────────────────────────────────────────

/**
 * Builds the logo background rectangle and the logo image.
 * @param logo - Validated logo.
 * @param layout - Logo layout.
 * @returns SVG markup.
 */
function buildLogoMarkup(logo: RenderLogo, layout: LogoLayout): string {
	const { backgroundRect, imageRect } = layout;

	return [
		`<rect class="svelte-qrcode-logo-background" x="${formatNumber(backgroundRect.x)}" y="${formatNumber(backgroundRect.y)}"`,
		` width="${formatNumber(backgroundRect.width)}" height="${formatNumber(backgroundRect.height)}"`,
		` fill="${escapeXml(logo.backgroundColor)}" shape-rendering="crispEdges"/>`,
		`<image class="svelte-qrcode-logo" href="${escapeXml(logo.dataUrl)}" x="${formatNumber(imageRect.x)}" y="${formatNumber(imageRect.y)}"`,
		` width="${formatNumber(imageRect.width)}" height="${formatNumber(imageRect.height)}" preserveAspectRatio="xMidYMid meet"/>`,
	].join("");
}

export type { LogoLayout, RenderLogo };

export { buildLogoMarkup, computeLogoLayout, getLogoWarnings, isModuleCoveredByLogo, validateLogo };
