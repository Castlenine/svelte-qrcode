import type {
	AnchorColors,
	AnchorsColors,
	AnchorsInnerShape,
	AnchorsOuterShape,
	DownloadFileFormat,
	ErrorCorrectionLevel,
	Gradient,
	ModulesShape,
	Shape,
	TypeNumber,
} from "#lib/index.js";

import { DEFAULT_QR_CODE_PROPS } from "#lib/index.js";

import { LIGHTNING_LOGO_IN_BASE64, LIGHTNING_LOGO_PATH, SAMPLE_DATA, TOTP_DATA } from "#shared/sample-values.js";

// ─── Types ──────────────────────────────────────────────────────────────────────

/** A color control that can be switched off (the prop then falls back to its default). */
interface OptionalColor {
	isEnabled: boolean;
	value: string;
}

/** Two-stop gradient controls. */
interface GradientOptions {
	endColor: string;
	isEnabled: boolean;
	rotationInDegrees: number;
	startColor: string;
	type: Gradient["type"];
}

type AnchorKey = (typeof ANCHOR_KEYS)[number];
type AnchorLayer = "inner" | "outer";
type AnchorsColorOptions = Record<AnchorKey, Record<AnchorLayer, OptionalColor>>;
type ErrorCorrectionChoice = ErrorCorrectionLevel | "auto";
type LogoSource = (typeof LOGO_SOURCES)[number];
type PackageVersion = (typeof PACKAGE_VERSIONS)[number];

/** `"inherit"` leaves the layer prop unset so it follows `shape`. */
type InheritableShape<T extends string> = T | "inherit";

/** Every playground control; serializable to JSON and restorable from a shared link. */
interface PlaygroundOptions {
	anchorsColors: AnchorsColorOptions;
	anchorsInnerColor: OptionalColor;
	anchorsInnerShape: InheritableShape<AnchorsInnerShape>;
	anchorsOuterColor: OptionalColor;
	anchorsOuterShape: InheritableShape<AnchorsOuterShape>;
	backgroundColor: string;
	backgroundGradient: GradientOptions;
	color: string;
	data: string;
	downloadUrlFileFormat: DownloadFileFormat;
	errorCorrectionLevel: ErrorCorrectionChoice;
	gradient: GradientOptions;
	hasBackgroundRoundedEdges: boolean;
	hasGappedModules: boolean;
	isResponsive: boolean;
	logoBackgroundColor: OptionalColor;
	logoPadding: number;
	logoSize: number;
	logoSource: LogoSource;
	modulesColor: OptionalColor;
	modulesShape: InheritableShape<ModulesShape>;
	/** Package version the install commands and the code example target; not a QRCode prop. */
	packageVersion: PackageVersion;
	padding: number;
	shape: Shape;
	shouldGenerateDownloadUrl: boolean;
	shouldPrependUtf8Bom: boolean;
	shouldRemoveModulesBehindLogo: boolean;
	shouldWaitForLogo: boolean;
	size: number;
	title: string;
	typeNumber: TypeNumber;
}

/** QRCode props derived from the playground options; `undefined` leaves a prop at its default. */
interface PlaygroundQrCodeProps {
	anchorsColors: AnchorsColors | undefined;
	anchorsInnerColor: string | undefined;
	anchorsInnerShape: AnchorsInnerShape | undefined;
	anchorsOuterColor: string | undefined;
	anchorsOuterShape: AnchorsOuterShape | undefined;
	backgroundColor: string;
	backgroundGradient: Gradient | undefined;
	color: string;
	data: string;
	downloadUrlFileFormat: DownloadFileFormat;
	errorCorrectionLevel: ErrorCorrectionLevel | undefined;
	gradient: Gradient | undefined;
	hasBackgroundRoundedEdges: boolean;
	hasGappedModules: boolean;
	isResponsive: boolean;
	logoBackgroundColor: string;
	logoInBase64: string;
	logoPadding: number;
	logoPath: string;
	logoSize: number;
	modulesColor: string | undefined;
	modulesShape: ModulesShape | undefined;
	padding: number;
	shape: Shape;
	shouldGenerateDownloadUrl: boolean;
	shouldPrependUtf8Bom: boolean;
	shouldRemoveModulesBehindLogo: boolean;
	shouldWaitForLogo: boolean;
	size: number;
	title: string | undefined;
	typeNumber: TypeNumber;
}

interface DataPreset {
	data: string;
	label: string;
}

/** Inclusive bounds and step of a numeric control. */
interface NumberRange {
	max: number;
	min: number;
	step: number;
}

// ─── Constants ──────────────────────────────────────────────────────────────────

const ANCHOR_KEYS = ["topLeft", "topRight", "bottomLeft"] as const;

const ANCHOR_LABELS: Readonly<Record<AnchorKey, string>> = {
	bottomLeft: "Bottom-left eye",
	topLeft: "Top-left eye",
	topRight: "Top-right eye",
} as const;

const DATA_PRESETS: readonly DataPreset[] = [
	{ data: SAMPLE_DATA, label: "URL" },
	{ data: "WIFI:T:WPA;S:MyNetwork;P:password;;", label: "Wi-Fi" },
	{ data: TOTP_DATA, label: "TOTP" },
	{ data: "Hello from Svelte! QR codes made simple.", label: "Text" },
	{ data: "0123456789012345", label: "Numeric" },
] as const;

const ERROR_CORRECTION_CHOICES = ["auto", "L", "M", "Q", "H"] as const;

const GRADIENT_TYPES = ["linear", "radial"] as const;

const LOGO_SOURCES = ["none", "path", "base64"] as const;

/** Longest `data` the playground accepts: the numeric capacity of version 40 at level L. */
const MAX_DATA_LENGTH = 7089;

/** Longest `title` the playground accepts: the QRCode limit. */
const MAX_TITLE_LENGTH = 512;

/** Bounds of every numeric control, shared by the sliders and the shared-link validation. */
const NUMBER_RANGES = {
	logoPadding: { max: 5, min: 0, step: 1 },
	logoSize: { max: 40, min: 5, step: 1 },
	padding: { max: 10, min: 0, step: 1 },
	rotationInDegrees: { max: 360, min: 0, step: 5 },
	size: { max: 1024, min: 64, step: 8 },
	typeNumber: { max: 40, min: 0, step: 1 },
} as const satisfies Record<string, NumberRange>;

/** Package versions the install commands and the code example can target: v4 for Svelte 5, v3 for Svelte 3 and 4. */
const PACKAGE_VERSIONS = ["v4", "v3"] as const;

const PACKAGE_VERSION_LABELS: Readonly<Record<PackageVersion, string>> = {
	v3: "v3 (Svelte 3 / 4)",
	v4: "v4 (Svelte 5)",
} as const;

/** Logo used by each logo source. */
const LOGO_VALUES = { base64: LIGHTNING_LOGO_IN_BASE64, path: LIGHTNING_LOGO_PATH } as const;

// ─── Defaults ───────────────────────────────────────────────────────────────────

/**
 * Builds a disabled optional color.
 * @param value - Color used once the control is enabled.
 * @returns The optional color.
 */
function createOptionalColor(value: string): OptionalColor {
	return { isEnabled: false, value };
}

/**
 * Builds the default playground options, matching the QRCode defaults (fresh objects on every call).
 * @returns The default options.
 */
function createDefaultOptions(): PlaygroundOptions {
	return {
		anchorsColors: {
			bottomLeft: { inner: createOptionalColor("#060906"), outer: createOptionalColor("#037003") },
			topLeft: { inner: createOptionalColor("#038003"), outer: createOptionalColor("#023a02") },
			topRight: { inner: createOptionalColor("#155e3b"), outer: createOptionalColor("#060906") },
		},
		anchorsInnerColor: createOptionalColor("#038003"),
		anchorsInnerShape: "inherit",
		anchorsOuterColor: createOptionalColor("#023a02"),
		anchorsOuterShape: "inherit",
		backgroundColor: DEFAULT_QR_CODE_PROPS.backgroundColor,
		backgroundGradient: {
			endColor: "#e6f6e6",
			isEnabled: false,
			rotationInDegrees: 90,
			startColor: "#ffffff",
			type: "linear",
		},
		color: DEFAULT_QR_CODE_PROPS.color,
		data: SAMPLE_DATA,
		downloadUrlFileFormat: DEFAULT_QR_CODE_PROPS.downloadUrlFileFormat,
		errorCorrectionLevel: "auto",
		gradient: { endColor: "#023a02", isEnabled: false, rotationInDegrees: 45, startColor: "#038003", type: "linear" },
		hasBackgroundRoundedEdges: DEFAULT_QR_CODE_PROPS.hasBackgroundRoundedEdges,
		hasGappedModules: DEFAULT_QR_CODE_PROPS.hasGappedModules,
		isResponsive: DEFAULT_QR_CODE_PROPS.isResponsive,
		logoBackgroundColor: createOptionalColor("#ffffff"),
		logoPadding: DEFAULT_QR_CODE_PROPS.logoPadding,
		logoSize: DEFAULT_QR_CODE_PROPS.logoSize,
		logoSource: "none",
		modulesColor: createOptionalColor("#060906"),
		modulesShape: "inherit",
		packageVersion: "v4",
		padding: DEFAULT_QR_CODE_PROPS.padding,
		shape: DEFAULT_QR_CODE_PROPS.shape,
		shouldGenerateDownloadUrl: DEFAULT_QR_CODE_PROPS.shouldGenerateDownloadUrl,
		shouldPrependUtf8Bom: DEFAULT_QR_CODE_PROPS.shouldPrependUtf8Bom,
		shouldRemoveModulesBehindLogo: DEFAULT_QR_CODE_PROPS.shouldRemoveModulesBehindLogo,
		shouldWaitForLogo: DEFAULT_QR_CODE_PROPS.shouldWaitForLogo,
		size: DEFAULT_QR_CODE_PROPS.size,
		title: "",
		typeNumber: DEFAULT_QR_CODE_PROPS.typeNumber,
	};
}

// ─── Props ──────────────────────────────────────────────────────────────────────

/**
 * Resolves an optional color control.
 * @param setting - Optional color control.
 * @returns The color, or `undefined` when the control is off.
 */
function resolveOptionalColor(setting: OptionalColor): string | undefined {
	return setting.isEnabled ? setting.value : undefined;
}

/**
 * Builds a two-stop gradient from its controls; radial gradients carry no rotation.
 * @param setting - Gradient controls.
 * @returns The gradient, or `undefined` when it is off.
 */
function buildGradient(setting: GradientOptions): Gradient | undefined {
	if (!setting.isEnabled) return undefined;

	const COLOR_STOPS = [
		{ color: setting.startColor, offsetInPercent: 0 },
		{ color: setting.endColor, offsetInPercent: 100 },
	] as const;

	if (setting.type === "radial") return { colorStops: COLOR_STOPS, type: "radial" };

	return { colorStops: COLOR_STOPS, rotationInDegrees: setting.rotationInDegrees, type: "linear" };
}

/**
 * Builds the per-anchor colors, keeping only the anchors with at least one enabled color.
 * @param settings - Color controls of the three anchors.
 * @returns The per-anchor colors, or `undefined` when none is enabled.
 */
function buildAnchorsColors(settings: AnchorsColorOptions): AnchorsColors | undefined {
	const ENTRIES = ANCHOR_KEYS.flatMap((anchorKey): [AnchorKey, AnchorColors][] => {
		const OUTER = resolveOptionalColor(settings[anchorKey].outer);
		const INNER = resolveOptionalColor(settings[anchorKey].inner);

		if (OUTER == null && INNER == null) return [];

		return [[anchorKey, { ...(OUTER == null ? {} : { outer: OUTER }), ...(INNER == null ? {} : { inner: INNER }) }]];
	});

	return ENTRIES.length === 0 ? undefined : Object.fromEntries(ENTRIES);
}

/**
 * Converts an inheritable layer shape to its prop value.
 * @param shape - Layer shape, or `"inherit"`.
 * @returns The shape, or `undefined` to follow `shape`.
 */
function resolveLayerShape<T extends string>(shape: InheritableShape<T>): T | undefined {
	return shape === "inherit" ? undefined : shape;
}

/**
 * Derives the QRCode props from the playground options. Inert props keep their component default so the code example
 * never lists them: every logo prop while the logo source is `"none"` (`logoWidth` and `logoHeight` are never set), and
 * `downloadUrlFileFormat` while `shouldGenerateDownloadUrl` is off.
 * @param options - Playground options.
 * @returns The props, `undefined` where the component default applies.
 */
function buildQrCodeProps(options: PlaygroundOptions): PlaygroundQrCodeProps {
	const HAS_LOGO = options.logoSource !== "none";
	const HAS_LOGO_PATH = options.logoSource === "path";

	return {
		anchorsColors: buildAnchorsColors(options.anchorsColors),
		anchorsInnerColor: resolveOptionalColor(options.anchorsInnerColor),
		anchorsInnerShape: resolveLayerShape(options.anchorsInnerShape),
		anchorsOuterColor: resolveOptionalColor(options.anchorsOuterColor),
		anchorsOuterShape: resolveLayerShape(options.anchorsOuterShape),
		backgroundColor: options.backgroundColor,
		backgroundGradient: buildGradient(options.backgroundGradient),
		color: options.color,
		data: options.data,
		downloadUrlFileFormat: options.shouldGenerateDownloadUrl
			? options.downloadUrlFileFormat
			: DEFAULT_QR_CODE_PROPS.downloadUrlFileFormat,
		errorCorrectionLevel: options.errorCorrectionLevel === "auto" ? undefined : options.errorCorrectionLevel,
		gradient: buildGradient(options.gradient),
		hasBackgroundRoundedEdges: options.hasBackgroundRoundedEdges,
		hasGappedModules: options.hasGappedModules,
		isResponsive: options.isResponsive,
		logoBackgroundColor:
			(HAS_LOGO ? resolveOptionalColor(options.logoBackgroundColor) : undefined) ??
			DEFAULT_QR_CODE_PROPS.logoBackgroundColor,
		logoInBase64: options.logoSource === "base64" ? LOGO_VALUES.base64 : DEFAULT_QR_CODE_PROPS.logoInBase64,
		logoPadding: HAS_LOGO ? options.logoPadding : DEFAULT_QR_CODE_PROPS.logoPadding,
		logoPath: HAS_LOGO_PATH ? LOGO_VALUES.path : DEFAULT_QR_CODE_PROPS.logoPath,
		logoSize: HAS_LOGO ? options.logoSize : DEFAULT_QR_CODE_PROPS.logoSize,
		modulesColor: resolveOptionalColor(options.modulesColor),
		modulesShape: resolveLayerShape(options.modulesShape),
		padding: options.padding,
		shape: options.shape,
		shouldGenerateDownloadUrl: options.shouldGenerateDownloadUrl,
		shouldPrependUtf8Bom: options.shouldPrependUtf8Bom,
		shouldRemoveModulesBehindLogo: HAS_LOGO
			? options.shouldRemoveModulesBehindLogo
			: DEFAULT_QR_CODE_PROPS.shouldRemoveModulesBehindLogo,
		shouldWaitForLogo: HAS_LOGO_PATH ? options.shouldWaitForLogo : DEFAULT_QR_CODE_PROPS.shouldWaitForLogo,
		size: options.size,
		title: options.title === "" ? undefined : options.title,
		typeNumber: options.typeNumber,
	};
}

export type {
	AnchorLayer,
	DataPreset,
	GradientOptions,
	InheritableShape,
	NumberRange,
	OptionalColor,
	PackageVersion,
	PlaygroundOptions,
	PlaygroundQrCodeProps,
};

export {
	ANCHOR_KEYS,
	ANCHOR_LABELS,
	buildQrCodeProps,
	createDefaultOptions,
	DATA_PRESETS,
	ERROR_CORRECTION_CHOICES,
	GRADIENT_TYPES,
	LOGO_SOURCES,
	MAX_DATA_LENGTH,
	MAX_TITLE_LENGTH,
	NUMBER_RANGES,
	PACKAGE_VERSION_LABELS,
	PACKAGE_VERSIONS,
};
