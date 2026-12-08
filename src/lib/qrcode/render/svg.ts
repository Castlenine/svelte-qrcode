import type { AnchorPosition, AnchorsInnerShape, AnchorsOuterShape, ModulesShape } from "#lib/qrcode/types.js";
import type { Fill, Paint, PaintArea } from "./paint.js";
import type { Frame } from "./path.js";
import type { LogoLayout, RenderLogo } from "./logo.js";
import type { QrMatrix } from "#lib/qrcode/encoder/encode.js";

import { ANCHOR_POSITIONS, ANCHORS_INNER_SHAPES, ANCHORS_OUTER_SHAPES, MODULES_SHAPES } from "#lib/qrcode/types.js";
import { assertInvariant } from "#lib/qrcode/invariant.js";
import { isFinderPatternModule } from "#lib/qrcode/encoder/encode.js";

import {
	ANCHOR_OUTER_SHAPE_BUILDERS,
	ANCHOR_SIZE,
	getAnchorShapeWarnings,
	getInnerShapeBuilder,
} from "./anchor-shapes.js";
import {
	MODULE_SHAPE_BUILDERS,
	NEIGHBOR_BOTTOM,
	NEIGHBOR_LEFT,
	NEIGHBOR_RIGHT,
	NEIGHBOR_TOP,
} from "./module-shapes.js";
import { buildLogoMarkup, computeLogoLayout, getLogoWarnings, isModuleCoveredByLogo, validateLogo } from "./logo.js";
import { escapeXml } from "./escape.js";
import { formatNumber } from "./path.js";
import { resolvePaint, validateFill } from "./paint.js";

// ─── Types ──────────────────────────────────────────────────────────────────────

interface AnchorFills {
	inner: Fill;
	outer: Fill;
}

interface RenderOptions {
	anchorsFills: Readonly<Record<AnchorPosition, AnchorFills>>;
	anchorsInnerShape: AnchorsInnerShape;
	anchorsOuterShape: AnchorsOuterShape;
	backgroundFill: Fill;
	/** Round the background corners (`rx="10"`). */
	hasBackgroundRoundedEdges: boolean;
	/** Scale every module glyph to 90% around its cell center; connected shapes drop their bridges. */
	hasGappedModules: boolean;
	/** Height in pixels. */
	height: number;
	/**
	 * `id` of the `<svg>` and prefix of every gradient id (`<idPrefix>-gradient-<hash>`); `undefined` (or `null` from an
	 * untyped consumer) leaves the `<svg>` without an id and prefixes gradient ids with `svelte-qrcode`.
	 */
	idPrefix?: string;
	/** `true`: `viewBox` only, the SVG scales to its container; `false`: `width`/`height` attributes too. */
	isResponsive: boolean;
	logo?: RenderLogo;
	matrix: QrMatrix;
	modulesFill: Fill;
	modulesShape: ModulesShape;
	/** Quiet zone around the symbol, in modules (0 allowed). */
	paddingInModules: number;
	/**
	 * Accessible name of the `<svg>` (`aria-label`, plus a `<title>` first child), at most 512 characters, rendered as
	 * given; `undefined`, `null` (from an untyped consumer), `""` or a whitespace-only string labels it "QR code"
	 * without a `<title>`.
	 */
	title?: string;
	/** Width in pixels. */
	width: number;
}

/**
 * Attributes of the root `<svg>`, in markup order, as plain (unescaped) values: whoever writes them into markup
 * escapes them (the `svg` string through `escapeXml`, Svelte when the component spreads them).
 */
interface SvgRootAttributes {
	/** The validated `idPrefix`; absent when none is set. */
	readonly id?: string;
	readonly role: "img";
	/** The `title`, or "QR code" when it is unset or blank. */
	readonly "aria-label": string;
	readonly xmlns: typeof SVG_NAMESPACE;
	readonly version: "1.1";
	/** Absent when responsive. */
	readonly width?: string;
	/** Absent when responsive. */
	readonly height?: string;
	readonly viewBox: string;
}

interface RenderResult {
	/** Attributes of the root `<svg>`, as plain values. */
	attributes: SvgRootAttributes;
	/**
	 * Markup inside the root `<svg>` (`<title>` when set, gradients, background, anchors, modules, logo); every
	 * consumer string in it is escaped.
	 */
	content: string;
	/** Complete, self-contained `<svg>` markup: `attributes` (escaped) around `content`. */
	svg: string;
	/**
	 * Human-readable scannability warnings (e.g. an outer `circle` anchor frame without the inner `circle` core, or a
	 * logo too large for the error correction level).
	 */
	warnings: readonly string[];
}

/** Pixel geometry of the module grid. */
interface Grid {
	moduleHeight: number;
	moduleWidth: number;
	paddingInModules: number;
	size: number;
}

// ─── Constants ──────────────────────────────────────────────────────────────────

const GAPPED_MODULE_SCALE = 0.9;
const BACKGROUND_CORNER_RADIUS = 10;
const CRISP_EDGES_ATTRIBUTE = ' shape-rendering="crispEdges"';
/** Gradient id prefix when no `idPrefix` is set. */
const DEFAULT_ID_PREFIX = "svelte-qrcode";
const MAX_ID_LENGTH = 64;
/** A letter, then letters, digits, `_` or `-`: valid as an XML and HTML id and inside `url(#…)` unescaped. */
const ID_PATTERN = /^[A-Za-z][\w-]*$/;
/** Accessible name when no `title` is set. */
const DEFAULT_ACCESSIBLE_NAME = "QR code";
const MAX_TITLE_LENGTH = 512;
const SVG_NAMESPACE = "http://www.w3.org/2000/svg";

// ─── Validation ─────────────────────────────────────────────────────────────────

/**
 * Tells whether a value is a finite number above 0.
 * @param value - Candidate.
 * @returns Whether `value` is a usable pixel size.
 */
function isPositiveFiniteNumber(value: unknown): value is number {
	return typeof value === "number" && Number.isFinite(value) && value > 0;
}

/**
 * Rejects a shape name outside its catalog (untyped consumers can pass any value at runtime).
 * @param value - Candidate shape.
 * @param catalog - Accepted shape names.
 * @param label - Name of the value in error messages.
 * @throws {Error} When `value` is not in `catalog`.
 */
function validateShape(value: unknown, catalog: readonly string[], label: string): void {
	if (!catalog.includes(value as string)) {
		throw new Error(`Unknown ${label} "${String(value)}": expected one of ${catalog.join(", ")}`);
	}
}

/**
 * Rejects an id prefix that is not a valid, bounded XML/HTML id.
 * @param idPrefix - Candidate id prefix (`undefined` and `null` are accepted).
 * @throws {Error} When `idPrefix` is set but is not a string, is longer than 64 characters, or does not start with
 * a letter followed by letters, digits, `_` or `-`.
 */
function validateIdPrefix(idPrefix: unknown): void {
	if (idPrefix == null) return;

	const IS_VALID_ID = typeof idPrefix === "string" && idPrefix.length <= MAX_ID_LENGTH && ID_PATTERN.test(idPrefix);

	if (!IS_VALID_ID) {
		const RECEIVED = typeof idPrefix === "string" ? JSON.stringify(idPrefix) : typeof idPrefix;

		throw new Error(
			`id must start with a letter followed by letters, digits, "_" or "-" (at most ${MAX_ID_LENGTH} characters), received ${RECEIVED}`,
		);
	}
}

/**
 * Rejects a title that is not a bounded string.
 * @param title - Candidate title (`undefined` and `null` are accepted).
 * @throws {Error} When `title` is set but is not a string, or is longer than 512 characters.
 */
function validateTitle(title: unknown): void {
	if (title == null) return;

	if (typeof title !== "string") throw new Error(`title must be a string, received ${typeof title}`);

	if (title.length > MAX_TITLE_LENGTH) {
		throw new Error(`title must be at most ${MAX_TITLE_LENGTH} characters, received ${title.length}`);
	}
}

/**
 * Rejects render options that untyped consumers may pass at runtime.
 * @param options - Render options as received.
 * @throws {Error} When width or height is not a finite positive number, the padding is negative or not finite,
 * the id prefix or title is invalid, a shape is unknown, a fill or gradient is invalid, or the logo is invalid.
 */
function validateRenderOptions(options: RenderOptions): void {
	const WIDTH: unknown = options.width;
	const HEIGHT: unknown = options.height;
	const PADDING_IN_MODULES: unknown = options.paddingInModules;
	const ANCHORS_FILLS: unknown = options.anchorsFills;

	validateIdPrefix(options.idPrefix);
	validateTitle(options.title);

	if (!isPositiveFiniteNumber(WIDTH) || !isPositiveFiniteNumber(HEIGHT)) {
		throw new Error(`Width and height must be finite numbers above 0, received ${String(WIDTH)} and ${String(HEIGHT)}`);
	}

	if (typeof PADDING_IN_MODULES !== "number" || !Number.isFinite(PADDING_IN_MODULES) || PADDING_IN_MODULES < 0) {
		throw new Error(`Padding must be a finite number of modules, 0 or more, received ${String(PADDING_IN_MODULES)}`);
	}

	validateShape(options.modulesShape, MODULES_SHAPES, "modules shape");
	validateShape(options.anchorsOuterShape, ANCHORS_OUTER_SHAPES, "anchors outer shape");
	validateShape(options.anchorsInnerShape, ANCHORS_INNER_SHAPES, "anchors inner shape");
	validateFill(options.backgroundFill, "Background fill");
	validateFill(options.modulesFill, "Modules fill");

	if (typeof ANCHORS_FILLS !== "object" || ANCHORS_FILLS == null) {
		throw new Error("Anchors fills must be an object with top-left, top-right and bottom-left entries");
	}

	ANCHOR_POSITIONS.forEach((position) => {
		const ANCHOR_FILLS: unknown = (ANCHORS_FILLS as Readonly<Record<string, unknown>>)[position];

		if (typeof ANCHOR_FILLS !== "object" || ANCHOR_FILLS == null) {
			throw new Error(`Anchors fills must have a ${position} entry with outer and inner fills`);
		}

		const { inner, outer } = ANCHOR_FILLS as Readonly<Record<keyof AnchorFills, unknown>>;

		validateFill(outer, `${position} anchor outer fill`);
		validateFill(inner, `${position} anchor inner fill`);
	});

	if (options.logo != null) validateLogo(options.logo);

	assertInvariant(
		options.matrix.modules.length === options.matrix.size * options.matrix.size,
		"matrix must hold size * size modules",
	);
}

// ─── Anchors ────────────────────────────────────────────────────────────────────

/**
 * Locates an anchor and tells how its canonical (top-left) shape is mirrored.
 * @param position - Anchor position.
 * @param size - Symbol side length in modules.
 * @returns Top-left module of the anchor and the mirrored axes.
 */
function getAnchorPlacement(
	position: AnchorPosition,
	size: number,
): { column: number; isMirroredX: boolean; isMirroredY: boolean; row: number } {
	switch (position) {
		case "top-left":
			return { column: 0, isMirroredX: false, isMirroredY: false, row: 0 };

		case "top-right":
			return { column: size - ANCHOR_SIZE, isMirroredX: true, isMirroredY: false, row: 0 };

		case "bottom-left":
			return { column: 0, isMirroredX: false, isMirroredY: true, row: size - ANCHOR_SIZE };

		default: {
			const UNKNOWN_POSITION: never = position;

			throw new Error(`Unknown anchor position "${String(UNKNOWN_POSITION)}"`);
		}
	}
}

/**
 * Resolves the outer and inner paints of one anchor.
 * @param fills - Validated anchor fills.
 * @param area - Area gradients span.
 * @param idPrefix - Validated prefix of gradient ids.
 * @returns Outer and inner paints.
 */
function resolveAnchorPaints(fills: AnchorFills, area: PaintArea, idPrefix: string): { inner: Paint; outer: Paint } {
	return { inner: resolvePaint(fills.inner, area, idPrefix), outer: resolvePaint(fills.outer, area, idPrefix) };
}

// ─── Layers ─────────────────────────────────────────────────────────────────────

/**
 * Marks the modules the module layer draws: dark, outside the finder patterns, and not removed behind the logo.
 * @param matrix - Encoded symbol.
 * @param logoLayout - Logo layout when the modules behind the logo are removed.
 * @returns `size * size` flags, row-major.
 */
function getDrawnModules(matrix: QrMatrix, logoLayout: LogoLayout | undefined): Uint8Array {
	const { modules, size } = matrix;

	return modules.map((module, index) => {
		const ROW = Math.floor(index / size);
		const COLUMN = index % size;
		const IS_DRAWN =
			module === 1 &&
			!isFinderPatternModule(ROW, COLUMN, size) &&
			(logoLayout == null || !isModuleCoveredByLogo(logoLayout, ROW, COLUMN));

		return IS_DRAWN ? 1 : 0;
	});
}

/**
 * Collects which orthogonal neighbors of a module are drawn.
 * @param drawnModules - Drawn-module flags.
 * @param size - Symbol side length.
 * @param index - Module index.
 * @returns Bitmask of `NEIGHBOR_*` flags.
 */
function getNeighbors(drawnModules: Uint8Array, size: number, index: number): number {
	const COLUMN = index % size;
	const HAS_TOP = index >= size && drawnModules[index - size] === 1;
	const HAS_RIGHT = COLUMN < size - 1 && drawnModules[index + 1] === 1;
	const HAS_BOTTOM = index < size * (size - 1) && drawnModules[index + size] === 1;
	const HAS_LEFT = COLUMN > 0 && drawnModules[index - 1] === 1;

	return (
		(HAS_TOP ? NEIGHBOR_TOP : 0) |
		(HAS_RIGHT ? NEIGHBOR_RIGHT : 0) |
		(HAS_BOTTOM ? NEIGHBOR_BOTTOM : 0) |
		(HAS_LEFT ? NEIGHBOR_LEFT : 0)
	);
}

/**
 * Builds the path data of the module layer: one glyph per drawn module, concatenated.
 * @param options - Layer options.
 * @param options.drawnModules - Drawn-module flags.
 * @param options.grid - Pixel geometry.
 * @param options.hasGappedModules - Whether glyphs shrink to 90% of their cell.
 * @param options.shape - Modules shape.
 * @returns Path data.
 */
function buildModulesPathData(options: {
	drawnModules: Uint8Array;
	grid: Grid;
	hasGappedModules: boolean;
	shape: ModulesShape;
}): string {
	const { drawnModules, grid, hasGappedModules, shape } = options;
	const { moduleHeight, moduleWidth, paddingInModules, size } = grid;
	const BUILD_GLYPH = MODULE_SHAPE_BUILDERS[shape];
	const SCALE = hasGappedModules ? GAPPED_MODULE_SCALE : 1;
	const INSET = (1 - SCALE) / 2;
	const PARTS: string[] = [];

	assertInvariant(drawnModules.length === size * size, "drawn-module flags must cover the symbol");

	drawnModules.forEach((isDrawn, index) => {
		if (isDrawn !== 1) return;

		const ROW = Math.floor(index / size);
		const COLUMN = index % size;
		const FRAME: Frame = {
			isMirroredX: false,
			isMirroredY: false,
			originX: (paddingInModules + COLUMN + INSET) * moduleWidth,
			originY: (paddingInModules + ROW + INSET) * moduleHeight,
			span: 1,
			unitHeight: SCALE * moduleHeight,
			unitWidth: SCALE * moduleWidth,
		};

		PARTS.push(
			BUILD_GLYPH({
				column: COLUMN,
				frame: FRAME,
				hasBridges: !hasGappedModules,
				neighbors: getNeighbors(drawnModules, size, index),
				row: ROW,
			}),
		);
	});

	return PARTS.join("");
}

/**
 * Builds the three anchor groups, each with an outer frame path and an inner core path.
 * @param options - Layer options.
 * @param options.grid - Pixel geometry.
 * @param options.innerShape - Inner core shape.
 * @param options.outerShape - Outer frame shape.
 * @param options.paints - Resolved paints per anchor position.
 * @returns Markup of the anchors group.
 */
function buildAnchorsMarkup(options: {
	grid: Grid;
	innerShape: AnchorsInnerShape;
	outerShape: AnchorsOuterShape;
	paints: Readonly<Record<AnchorPosition, { inner: Paint; outer: Paint }>>;
}): string {
	const { grid, innerShape, outerShape, paints } = options;
	const BUILD_OUTER = ANCHOR_OUTER_SHAPE_BUILDERS[outerShape];
	const BUILD_INNER = getInnerShapeBuilder({ innerShape, outerShape });
	const OUTER_RENDERING = outerShape === "square" ? CRISP_EDGES_ATTRIBUTE : "";
	const INNER_RENDERING = innerShape === "square" ? CRISP_EDGES_ATTRIBUTE : "";

	const GROUPS = ANCHOR_POSITIONS.map((position, positionIndex) => {
		const { column, isMirroredX, isMirroredY, row } = getAnchorPlacement(position, grid.size);
		const FRAME: Frame = {
			isMirroredX,
			isMirroredY,
			originX: (grid.paddingInModules + column) * grid.moduleWidth,
			originY: (grid.paddingInModules + row) * grid.moduleHeight,
			span: ANCHOR_SIZE,
			unitHeight: grid.moduleHeight,
			unitWidth: grid.moduleWidth,
		};

		const GLYPH = { frame: FRAME, positionIndex };

		return [
			`<g data-position="${position}">`,
			`<path class="svelte-qrcode-anchor-outer" fill="${paints[position].outer.value}"${OUTER_RENDERING} d="${BUILD_OUTER(GLYPH)}"/>`,
			`<path class="svelte-qrcode-anchor-inner" fill="${paints[position].inner.value}"${INNER_RENDERING} d="${BUILD_INNER(GLYPH)}"/>`,
			"</g>",
		].join("");
	});

	return `<g class="svelte-qrcode-anchors">${GROUPS.join("")}</g>`;
}

/**
 * Builds the background rectangle.
 * @param area - Pixel size of the QR code.
 * @param paint - Background paint.
 * @param hasRoundedEdges - Whether the corners are rounded.
 * @returns Markup.
 */
function buildBackgroundMarkup(area: PaintArea, paint: Paint, hasRoundedEdges: boolean): string {
	const CORNERS = hasRoundedEdges ? ` rx="${BACKGROUND_CORNER_RADIUS}"` : CRISP_EDGES_ATTRIBUTE;

	return `<rect class="svelte-qrcode-background" x="0" y="0" width="${formatNumber(area.width)}" height="${formatNumber(area.height)}"${CORNERS} fill="${paint.value}"/>`;
}

/**
 * Collects the distinct gradient definitions referenced by the paints.
 * @param paints - Every resolved paint.
 * @returns `<defs>` markup, or an empty string when no paint is a gradient.
 */
function buildDefinitionsMarkup(paints: readonly Paint[]): string {
	const DEFINITIONS = new Map(
		paints.flatMap((paint) => (paint.definition == null ? [] : [[paint.definition.id, paint.definition.markup]])),
	);

	return DEFINITIONS.size === 0 ? "" : `<defs>${[...DEFINITIONS.values()].join("")}</defs>`;
}

/**
 * Builds the attributes of the root `<svg>`, in markup order.
 * @param options - Render options (validated).
 * @param accessibleName - `aria-label` value.
 * @returns Plain (unescaped) attribute values.
 */
function buildRootAttributes(options: RenderOptions, accessibleName: string): SvgRootAttributes {
	const WIDTH = formatNumber(options.width);
	const HEIGHT = formatNumber(options.height);

	return {
		...(options.idPrefix == null ? {} : { id: options.idPrefix }),
		role: "img",
		"aria-label": accessibleName,
		xmlns: SVG_NAMESPACE,
		version: "1.1",
		...(options.isResponsive === true ? {} : { width: WIDTH, height: HEIGHT }),
		viewBox: `0 0 ${WIDTH} ${HEIGHT}`,
	};
}

/**
 * Serializes the root `<svg>` around its content, escaping every attribute value.
 * @param attributes - Root attributes, in markup order.
 * @param content - Inner markup (already escaped).
 * @returns Complete `<svg>` markup.
 */
function serializeSvg(attributes: SvgRootAttributes, content: string): string {
	const ATTRIBUTES_MARKUP = Object.entries(attributes)
		.map(([name, value]: [string, unknown]) => {
			assertInvariant(typeof value === "string", `root attribute "${name}" must be a string`);

			return ` ${name}="${escapeXml(value)}"`;
		})
		.join("");
	const SVG = `<svg${ATTRIBUTES_MARKUP}>${content}</svg>`;

	assertInvariant(SVG.startsWith("<svg") && SVG.endsWith("</svg>"), "serialized SVG must be one <svg> element");

	return SVG;
}

// ─── Render ─────────────────────────────────────────────────────────────────────

/**
 * Renders an encoded QR code as a self-contained, labeled SVG (`role="img"`, `aria-label`, optional `<title>`):
 * background, anchors (outer frame and inner core per position), modules, then the optional logo. Pure and
 * deterministic — identical options always give identical markup, so server and client renders match.
 * @param options - Render options.
 * @returns The root `<svg>` attributes, its inner markup, the complete SVG markup, and scannability warnings.
 * @throws {Error} When width or height is not a finite positive number, the padding is negative or not finite,
 * the id prefix or title is invalid, a shape is unknown, a fill or gradient is invalid, or the logo is invalid (see the
 * validation messages).
 */
function renderQrCodeSvg(options: RenderOptions): RenderResult {
	validateRenderOptions(options);

	const { height, logo, matrix, paddingInModules, width } = options;
	const AREA: PaintArea = { height, width };
	const CELL_COUNT = matrix.size + 2 * paddingInModules;
	const GRID: Grid = {
		moduleHeight: height / CELL_COUNT,
		moduleWidth: width / CELL_COUNT,
		paddingInModules,
		size: matrix.size,
	};

	const LOGO_LAYOUT =
		logo == null ? undefined : computeLogoLayout({ height, logo, paddingInModules, size: matrix.size, width });
	const DRAWN_MODULES = getDrawnModules(matrix, logo?.shouldRemoveModulesBehindLogo === true ? LOGO_LAYOUT : undefined);

	const ID_PREFIX = options.idPrefix ?? DEFAULT_ID_PREFIX;
	const BACKGROUND_PAINT = resolvePaint(options.backgroundFill, AREA, ID_PREFIX);
	const MODULES_PAINT = resolvePaint(options.modulesFill, AREA, ID_PREFIX);
	const ANCHORS_PAINTS: Readonly<Record<AnchorPosition, { inner: Paint; outer: Paint }>> = {
		"bottom-left": resolveAnchorPaints(options.anchorsFills["bottom-left"], AREA, ID_PREFIX),
		"top-left": resolveAnchorPaints(options.anchorsFills["top-left"], AREA, ID_PREFIX),
		"top-right": resolveAnchorPaints(options.anchorsFills["top-right"], AREA, ID_PREFIX),
	};

	const MODULES_RENDERING = options.modulesShape === "square" ? CRISP_EDGES_ATTRIBUTE : "";
	const MODULES_PATH_DATA = buildModulesPathData({
		drawnModules: DRAWN_MODULES,
		grid: GRID,
		hasGappedModules: options.hasGappedModules === true,
		shape: options.modulesShape,
	});

	const TITLE = options.title == null || options.title.trim() === "" ? undefined : options.title;
	const ATTRIBUTES = buildRootAttributes(options, TITLE ?? DEFAULT_ACCESSIBLE_NAME);

	const CONTENT = [
		TITLE == null ? "" : `<title>${escapeXml(TITLE)}</title>`,
		buildDefinitionsMarkup([
			BACKGROUND_PAINT,
			MODULES_PAINT,
			...ANCHOR_POSITIONS.flatMap((position) => [ANCHORS_PAINTS[position].outer, ANCHORS_PAINTS[position].inner]),
		]),
		buildBackgroundMarkup(AREA, BACKGROUND_PAINT, options.hasBackgroundRoundedEdges === true),
		buildAnchorsMarkup({
			grid: GRID,
			innerShape: options.anchorsInnerShape,
			outerShape: options.anchorsOuterShape,
			paints: ANCHORS_PAINTS,
		}),
		`<path class="svelte-qrcode-module" fill="${MODULES_PAINT.value}"${MODULES_RENDERING} d="${MODULES_PATH_DATA}"/>`,
		logo == null || LOGO_LAYOUT == null ? "" : buildLogoMarkup(logo, LOGO_LAYOUT),
	].join("");
	const WARNINGS = [
		...getAnchorShapeWarnings({ innerShape: options.anchorsInnerShape, outerShape: options.anchorsOuterShape }),
		...(LOGO_LAYOUT == null
			? []
			: getLogoWarnings({ errorCorrectionLevel: matrix.errorCorrectionLevel, layout: LOGO_LAYOUT, size: matrix.size })),
	];

	return { attributes: ATTRIBUTES, content: CONTENT, svg: serializeSvg(ATTRIBUTES, CONTENT), warnings: WARNINGS };
}

export type { AnchorFills, RenderOptions, RenderResult, SvgRootAttributes };

export type { RenderLogo } from "./logo.js";

export type { Fill } from "./paint.js";

export { renderQrCodeSvg };
