import type { DownloadFileFormat } from "./download.js";

// ─── Encoder ────────────────────────────────────────────────────────────────────

/**
 * Reed-Solomon error correction level: L (~7% recovery), M (~15%), Q (~25%), H (~30%).
 */
type ErrorCorrectionLevel = "L" | "M" | "Q" | "H";

/** Encoding mode of the data: digits only, the 45-character alphanumeric set, or UTF-8 bytes. */
type EncodingMode = "numeric" | "alphanumeric" | "byte";

/**
 * QR Code version (1–40), or `0` to use the smallest version that fits the data.
 */
type TypeNumber =
	| 0
	| 1
	| 2
	| 3
	| 4
	| 5
	| 6
	| 7
	| 8
	| 9
	| 10
	| 11
	| 12
	| 13
	| 14
	| 15
	| 16
	| 17
	| 18
	| 19
	| 20
	| 21
	| 22
	| 23
	| 24
	| 25
	| 26
	| 27
	| 28
	| 29
	| 30
	| 31
	| 32
	| 33
	| 34
	| 35
	| 36
	| 37
	| 38
	| 39
	| 40;

// ─── Shapes ─────────────────────────────────────────────────────────────────────

/** Every shape name accepted for the data modules. */
const MODULES_SHAPES = [
	"square",
	"small-square",
	"tilted-square",
	"circle",
	"small-circle",
	"connected-circle",
	"rounded",
	"extra-rounded",
	"classy",
	"classy-rounded",
	"leaf",
	"horizontal-bars",
	"vertical-bars",
	"diamond",
	"star",
	"cross",
	"sharp",
	"octagon",
] as const;

/** Every shape name accepted for the outer 7×7 frame of the three anchors (finder patterns). */
const ANCHORS_OUTER_SHAPES = [
	"square",
	"rounded",
	"extra-rounded",
	"circle",
	"squircle",
	"leaf",
	"leaf-inverted",
	"single-rounded-corner",
	"cut-corner",
	"bubble",
	"dotted",
	"dashed",
	"scalloped",
	"jagged",
	"tilted",
] as const;

/** Every shape name accepted for the inner 3×3 core of the three anchors (finder patterns). */
const ANCHORS_INNER_SHAPES = [
	"square",
	"rounded",
	"extra-rounded",
	"circle",
	"squircle",
	"leaf",
	"leaf-inverted",
	"single-rounded-corner",
	"cut-corner",
	"dots",
	"clover",
	"vertical-pills",
	"horizontal-pills",
	"diagonal",
	"pinched",
	"burst",
	"jagged",
	"tilted",
] as const;

/** Shape names valid on all three layers (modules, anchors outer, anchors inner), used by the `shape` shortcut. */
const SHAPES = ["square", "rounded", "extra-rounded", "circle", "leaf"] as const;

/** Positions of the three anchors (finder patterns). */
const ANCHOR_POSITIONS = ["top-left", "top-right", "bottom-left"] as const;

/** Shape of the data modules. */
type ModulesShape = (typeof MODULES_SHAPES)[number];

/** Shape of the outer 7×7 frame of the anchors. */
type AnchorsOuterShape = (typeof ANCHORS_OUTER_SHAPES)[number];

/** Shape of the inner 3×3 core of the anchors. */
type AnchorsInnerShape = (typeof ANCHORS_INNER_SHAPES)[number];

/** Shape shortcut applied to every layer that has no shape of its own. */
type Shape = (typeof SHAPES)[number];

/** Position of an anchor (finder pattern) in the symbol. */
type AnchorPosition = (typeof ANCHOR_POSITIONS)[number];

// ─── Colors ─────────────────────────────────────────────────────────────────────

interface GradientColorStop {
	/** Any CSS color. */
	color: string;
	/** Position of the stop along the gradient, from 0 to 100. */
	offsetInPercent: number;
}

interface Gradient {
	/** At least two stops. */
	colorStops: readonly GradientColorStop[];
	/** Direction of a linear gradient: 0 runs left to right, 90 top to bottom. Ignored by radial gradients. */
	rotationInDegrees?: number;
	type: "linear" | "radial";
}

interface AnchorColors {
	/** Color of the inner 3×3 core. */
	inner?: string;
	/** Color of the outer 7×7 frame. */
	outer?: string;
}

interface AnchorsColors {
	bottomLeft?: AnchorColors;
	topLeft?: AnchorColors;
	topRight?: AnchorColors;
}

// ─── Events ─────────────────────────────────────────────────────────────────────

/** Detail of the `qrCodeGenerated` and `qrCodeRegeneratedWithLogo` events: the encoding actually used. */
interface QrCodeGeneratedDetail {
	/** Resolved level: the `errorCorrectionLevel` prop, else `"H"` with a logo, else `"M"`. */
	errorCorrectionLevel: ErrorCorrectionLevel;
	mode: EncodingMode;
	/** Resolved QR Code version (1–40). */
	version: number;
}

/** Detail of the `downloadUrlGenerated` event. */
interface DownloadUrlGeneratedDetail {
	/** File format the URL was generated in. */
	fileFormat: DownloadFileFormat;
	/** `blob:` URL of the QR code image. */
	url: string;
}

export type {
	AnchorColors,
	AnchorPosition,
	AnchorsColors,
	AnchorsInnerShape,
	AnchorsOuterShape,
	DownloadUrlGeneratedDetail,
	EncodingMode,
	ErrorCorrectionLevel,
	Gradient,
	GradientColorStop,
	ModulesShape,
	QrCodeGeneratedDetail,
	Shape,
	TypeNumber,
};

export { ANCHOR_POSITIONS, ANCHORS_INNER_SHAPES, ANCHORS_OUTER_SHAPES, MODULES_SHAPES, SHAPES };
