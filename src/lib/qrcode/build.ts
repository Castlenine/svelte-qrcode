import type {
	AnchorColors,
	AnchorsColors,
	AnchorsInnerShape,
	AnchorsOuterShape,
	EncodingMode,
	ErrorCorrectionLevel,
	Gradient,
	ModulesShape,
	Shape,
	TypeNumber,
} from "./types.js";
import type { AnchorFills, Fill, RenderLogo, RenderOptions, SvgRootAttributes } from "./render/svg.js";

import { SHAPES } from "./types.js";
import { assertInvariant } from "./invariant.js";
import { encodeQrCode } from "./encoder/encode.js";
import { renderQrCodeSvg } from "./render/svg.js";

// ─── Types ──────────────────────────────────────────────────────────────────────

/** Every prop of the `QRCode` component that affects the rendered SVG, exactly as the consumer passed it. */
interface BuildProps {
	anchorsColors: AnchorsColors | undefined;
	anchorsInnerColor: string | undefined;
	anchorsInnerShape: AnchorsInnerShape | undefined;
	anchorsOuterColor: string | undefined;
	anchorsOuterShape: AnchorsOuterShape | undefined;
	backgroundColor: string;
	backgroundGradient: Gradient | undefined;
	color: string;
	data: string;
	errorCorrectionLevel: ErrorCorrectionLevel | undefined;
	gradient: Gradient | undefined;
	hasBackgroundRoundedEdges: boolean;
	hasGappedModules: boolean;
	height: number | undefined;
	/** `id` of the `<svg>` and prefix of its gradient ids; `undefined` (or `null`) keeps the hash-based gradient ids. */
	id: string | undefined;
	isResponsive: boolean;
	logoBackgroundColor: string;
	logoHeight: number | undefined;
	logoInBase64: string;
	logoPadding: number;
	logoPath: string;
	logoSize: number;
	logoWidth: number | undefined;
	modulesColor: string | undefined;
	modulesShape: ModulesShape | undefined;
	padding: number;
	shape: Shape;
	/** Also build `downloadSvg` (a fixed-size SVG the download URL is made from). */
	shouldGenerateDownloadUrl: boolean;
	shouldPrependUtf8Bom: boolean;
	shouldRemoveModulesBehindLogo: boolean;
	size: number;
	/** Accessible name of the `<svg>`; `undefined`, `null`, `""` or whitespace only uses the default label. */
	title: string | undefined;
	typeNumber: TypeNumber;
	width: number | undefined;
}

interface BuildSuccess {
	/** Attributes of the root `<svg>` of `svg`, as plain (unescaped) values. */
	attributes: SvgRootAttributes;
	/** Markup inside the root `<svg>` of `svg`; every consumer string in it is escaped. */
	content: string;
	/** Fixed-size SVG (explicit `width`/`height`) to rasterize for downloads; `undefined` unless `shouldGenerateDownloadUrl`. */
	downloadSvg: string | undefined;
	/** Level actually used: the prop, else `H` when a logo is set, else `M`. */
	errorCorrectionLevel: ErrorCorrectionLevel;
	/** Resolved height in pixels. */
	height: number;
	isSuccess: true;
	/** Encoding mode the data was encoded in. */
	mode: EncodingMode;
	/** SVG markup to display; every consumer string in it is escaped. */
	svg: string;
	/** Resolved QR Code version (1–40). */
	version: number;
	/** Scannability warnings from the renderer. */
	warnings: readonly string[];
	/** Resolved width in pixels. */
	width: number;
}

interface BuildFailure {
	/** Readable reason, suitable for the `onQrCodeGenerationFailed` callback. */
	errorMessage: string;
	isSuccess: false;
}

type BuildResult = BuildFailure | BuildSuccess;

// ─── Validation ─────────────────────────────────────────────────────────────────

/**
 * Tells whether a value is one of the shape names valid on every layer.
 * @param value - Candidate.
 * @returns Whether `value` is a `Shape`.
 */
function isShape(value: unknown): value is Shape {
	return SHAPES.some((shape) => shape === value);
}

/**
 * Rejects a number that is not finite or not above 0.
 * @param value - Candidate.
 * @param label - Prop name in the error message.
 * @throws {Error} When `value` is not a finite number above 0.
 */
function validatePositiveNumber(value: unknown, label: string): void {
	if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
		throw new Error(`${label} must be a finite number above 0, received ${String(value)}`);
	}
}

/**
 * Rejects a number that is not finite or is negative.
 * @param value - Candidate.
 * @param label - Prop name in the error message.
 * @throws {Error} When `value` is not a finite number, 0 or more.
 */
function validateNonNegativeNumber(value: unknown, label: string): void {
	if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
		throw new Error(`${label} must be a finite number, 0 or more, received ${String(value)}`);
	}
}

/**
 * Rejects the props the renderer cannot see as given: `size` and `shape` only reach it through fallbacks, and the
 * logo sizes are checked here so a failure never depends on whether the logo has loaded yet.
 * @param props - Component props.
 * @throws {Error} When `shape` is unknown or a size prop is invalid.
 */
function validateProps(props: BuildProps): void {
	if (!isShape(props.shape)) {
		throw new Error(`Unknown shape "${String(props.shape)}": expected one of ${SHAPES.join(", ")}`);
	}

	validatePositiveNumber(props.size, "size");
	validateNonNegativeNumber(props.logoSize, "logoSize");
	validateNonNegativeNumber(props.logoPadding, "logoPadding");

	if (props.logoWidth != null) validateNonNegativeNumber(props.logoWidth, "logoWidth");

	if (props.logoHeight != null) validateNonNegativeNumber(props.logoHeight, "logoHeight");
}

// ─── Resolution ─────────────────────────────────────────────────────────────────

/**
 * Turns an optional color into a solid fill, or falls back to the foreground fill.
 * @param color - Explicit color, if any.
 * @param foregroundFill - Fill used when no color is set.
 * @returns Fill.
 */
function toFill(color: string | undefined, foregroundFill: Fill): Fill {
	return color == null ? foregroundFill : { color, type: "solid" };
}

/**
 * Resolves the fills of one anchor: per-anchor color, then the shared anchor color, then (for the inner core)
 * the outer color, then the foreground fill.
 * @param options - Colors in precedence order.
 * @param options.anchorColors - Per-anchor colors from `anchorsColors`.
 * @param options.anchorsInnerColor - Shared inner color.
 * @param options.anchorsOuterColor - Shared outer color.
 * @param options.foregroundFill - Gradient or modules color.
 * @returns Outer and inner fills.
 */
function resolveAnchorFills(options: {
	anchorColors: AnchorColors | undefined;
	anchorsInnerColor: string | undefined;
	anchorsOuterColor: string | undefined;
	foregroundFill: Fill;
}): AnchorFills {
	const { anchorColors, anchorsInnerColor, anchorsOuterColor, foregroundFill } = options;
	const OUTER_COLOR = anchorColors?.outer ?? anchorsOuterColor;
	const INNER_COLOR = anchorColors?.inner ?? anchorsInnerColor ?? OUTER_COLOR;

	return { inner: toFill(INNER_COLOR, foregroundFill), outer: toFill(OUTER_COLOR, foregroundFill) };
}

/**
 * Resolves the fills of the three anchors.
 * @param props - Component props.
 * @param foregroundFill - Gradient or modules color.
 * @returns Fills per anchor position.
 */
function resolveAnchorsFills(props: BuildProps, foregroundFill: Fill): RenderOptions["anchorsFills"] {
	const { anchorsColors, anchorsInnerColor, anchorsOuterColor } = props;

	return {
		"bottom-left": resolveAnchorFills({
			anchorColors: anchorsColors?.bottomLeft,
			anchorsInnerColor,
			anchorsOuterColor,
			foregroundFill,
		}),
		"top-left": resolveAnchorFills({
			anchorColors: anchorsColors?.topLeft,
			anchorsInnerColor,
			anchorsOuterColor,
			foregroundFill,
		}),
		"top-right": resolveAnchorFills({
			anchorColors: anchorsColors?.topRight,
			anchorsInnerColor,
			anchorsOuterColor,
			foregroundFill,
		}),
	};
}

/**
 * Resolves the logo layer.
 * @param props - Component props.
 * @param fetchedLogoDataUrl - Data URL loaded from `logoPath`, or `""`.
 * @returns The logo, or `undefined` when neither `logoInBase64` nor a fetched logo is available.
 */
function resolveLogo(props: BuildProps, fetchedLogoDataUrl: string): RenderLogo | undefined {
	// `||`, not `??`: an empty string means "no logo" / "same as the QR code background"
	const DATA_URL = props.logoInBase64 || fetchedLogoDataUrl;

	if (!DATA_URL) return undefined;

	return {
		backgroundColor: props.logoBackgroundColor || props.backgroundColor,
		dataUrl: DATA_URL,
		heightInPercent: props.logoHeight ?? props.logoSize,
		paddingInModules: props.logoPadding,
		shouldRemoveModulesBehindLogo: props.shouldRemoveModulesBehindLogo === true,
		widthInPercent: props.logoWidth ?? props.logoSize,
	};
}

/**
 * Builds the download SVG when requested: the displayed SVG when it already has a fixed size, else a fixed-size
 * render of the same options.
 * @param props - Component props.
 * @param renderOptions - Options of the displayed render.
 * @param svg - Displayed SVG.
 * @returns Fixed-size SVG, or `undefined` when `shouldGenerateDownloadUrl` is off.
 */
function resolveDownloadSvg(props: BuildProps, renderOptions: RenderOptions, svg: string): string | undefined {
	if (props.shouldGenerateDownloadUrl !== true) return undefined;

	if (!renderOptions.isResponsive) return svg;

	return renderQrCodeSvg({ ...renderOptions, isResponsive: false }).svg;
}

/**
 * Resolves the props, encodes the data and renders the SVG.
 * @param props - Component props.
 * @param fetchedLogoDataUrl - Data URL loaded from `logoPath`, or `""`.
 * @returns Successful build.
 * @throws {Error} On any invalid prop or when the data does not fit (encoder and renderer messages).
 */
function buildOrThrow(props: BuildProps, fetchedLogoDataUrl: string): BuildSuccess {
	validateProps(props);

	// Based on the props, not on the loaded logo, so the version does not change when a fetched logo arrives
	const HAS_LOGO = Boolean(props.logoInBase64 || props.logoPath);
	const ERROR_CORRECTION_LEVEL = props.errorCorrectionLevel ?? (HAS_LOGO ? "H" : "M");
	const MATRIX = encodeQrCode({
		data: props.data,
		errorCorrectionLevel: ERROR_CORRECTION_LEVEL,
		shouldPrependUtf8Bom: props.shouldPrependUtf8Bom === true,
		typeNumber: props.typeNumber,
	});

	const FOREGROUND_FILL: Fill =
		props.gradient == null
			? { color: props.modulesColor ?? props.color, type: "solid" }
			: { gradient: props.gradient, type: "gradient" };
	const RENDER_OPTIONS: RenderOptions = {
		anchorsFills: resolveAnchorsFills(props, FOREGROUND_FILL),
		anchorsInnerShape: props.anchorsInnerShape ?? props.shape,
		anchorsOuterShape: props.anchorsOuterShape ?? props.shape,
		backgroundFill:
			props.backgroundGradient == null
				? { color: props.backgroundColor, type: "solid" }
				: { gradient: props.backgroundGradient, type: "gradient" },
		hasBackgroundRoundedEdges: props.hasBackgroundRoundedEdges === true,
		hasGappedModules: props.hasGappedModules === true,
		height: props.height ?? props.size,
		idPrefix: props.id,
		isResponsive: props.isResponsive === true,
		logo: resolveLogo(props, fetchedLogoDataUrl),
		matrix: MATRIX,
		modulesFill: FOREGROUND_FILL,
		modulesShape: props.modulesShape ?? props.shape,
		paddingInModules: props.padding,
		title: props.title,
		width: props.width ?? props.size,
	};

	const { attributes, content, svg, warnings } = renderQrCodeSvg(RENDER_OPTIONS);

	assertInvariant(MATRIX.errorCorrectionLevel === ERROR_CORRECTION_LEVEL, "matrix must use the resolved level");
	assertInvariant(svg.startsWith("<svg"), "renderer must return SVG markup");

	return {
		attributes,
		content,
		downloadSvg: resolveDownloadSvg(props, RENDER_OPTIONS, svg),
		errorCorrectionLevel: ERROR_CORRECTION_LEVEL,
		height: RENDER_OPTIONS.height,
		isSuccess: true,
		mode: MATRIX.mode,
		svg,
		version: MATRIX.version,
		warnings,
		width: RENDER_OPTIONS.width,
	};
}

// ─── Entry point ────────────────────────────────────────────────────────────────

/**
 * Resolves the component props (fallback chains, error correction level, fills, logo), encodes the data and
 * renders the SVG. Pure; never throws — every failure becomes a `BuildFailure` with a readable message.
 * @param props - Component props as passed by the consumer.
 * @param fetchedLogoDataUrl - Data URL loaded from `logoPath`, or `""` while none is loaded; `logoInBase64` wins
 * over it.
 * @returns The SVG markup and its metadata, or the failure message.
 */
function buildQrCode(props: BuildProps, fetchedLogoDataUrl: string): BuildResult {
	try {
		return buildOrThrow(props, fetchedLogoDataUrl);
	} catch (error) {
		return { errorMessage: error instanceof Error ? error.message : String(error), isSuccess: false };
	}
}

export type { BuildFailure, BuildProps, BuildResult, BuildSuccess };

export { buildQrCode };
