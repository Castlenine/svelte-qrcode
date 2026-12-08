import type { DownloadFileFormat } from "./download.js";
import type { SVGAttributes } from "svelte/elements";
import type { Snippet } from "svelte";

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

// ─── Callbacks ──────────────────────────────────────────────────────────────────

/** Argument of `onQrCodeGenerated` and `onQrCodeRegeneratedWithLogo`: the encoding actually used. */
interface QrCodeGeneratedDetail {
	/** Resolved level: the `errorCorrectionLevel` prop, else `"H"` with a logo, else `"M"`. */
	errorCorrectionLevel: ErrorCorrectionLevel;
	mode: EncodingMode;
	/** Resolved QR Code version (1–40). */
	version: number;
}

/** Argument of `onDownloadUrlGenerated`. */
interface DownloadUrlGeneratedDetail {
	/** File format the URL was generated in. */
	fileFormat: DownloadFileFormat;
	/** `blob:` URL of the QR code image. */
	url: string;
}

/** Type of `onQrCodeGenerated` and `onQrCodeRegeneratedWithLogo`. */
type QrCodeGeneratedCallback = (detail: QrCodeGeneratedDetail) => void;

/** Type of `onQrCodeGenerationFailed`; receives the reason. */
type QrCodeGenerationFailedCallback = (message: string) => void;

/** Type of `onDownloadUrlGenerated`. */
type DownloadUrlGeneratedCallback = (detail: DownloadUrlGeneratedDetail) => void;

/** Type of `onDownloadUrlGenerationFailed`; receives the reason. */
type DownloadUrlGenerationFailedCallback = (message: string) => void;

// ─── Component props ────────────────────────────────────────────────────────────

/** Props the `QRCode` component defines itself (every other `<svg>` attribute is forwarded). */
interface QrCodeOwnProps {
	/** Text or URL encoded in the QR code; a lone UTF-16 surrogate fails the generation. **Required.** */
	data: string;

	/**
	 * Current `blob:` URL of the QR code image while `shouldGenerateDownloadUrl` is `true`; `undefined` until the
	 * component issues one. Owned by the component: read it with `bind:downloadUrl` (the bound variable may start
	 * `undefined`); the component only writes it after issuing a URL. It revokes a URL when it replaces it, when a
	 * later generation fails or `shouldGenerateDownloadUrl` turns off (both reset `downloadUrl` to `undefined`), and
	 * when it is destroyed (leaving `downloadUrl` untouched).
	 * @default undefined
	 */
	downloadUrl?: string | undefined;

	/**
	 * QR Code version (1–40), or `0` for the smallest version that fits the data. Generation fails when the data
	 * does not fit the requested version.
	 * @default 0
	 */
	typeNumber?: TypeNumber;

	/**
	 * Background color (any CSS color).
	 * @default "#ffffff"
	 */
	backgroundColor?: string;

	/**
	 * Foreground color, used by the modules and anchors that have no color of their own.
	 * @default "#000000"
	 */
	color?: string;

	/**
	 * Shape shortcut applied to the modules and both anchor layers unless `modulesShape`, `anchorsOuterShape` or
	 * `anchorsInnerShape` is set.
	 * @default "square"
	 */
	shape?: Shape;

	/**
	 * Quiet zone around the code, in modules (`0` allowed; the QR specification recommends 4).
	 * @default 1
	 */
	padding?: number;

	/**
	 * Width and height in pixels.
	 * @default 256
	 */
	size?: number;

	/**
	 * Logo as a `data:image/…` URL. Takes precedence over `logoPath` and renders immediately, without a fetch.
	 * @default ""
	 */
	logoInBase64?: string;

	/**
	 * URL or path of a logo image, fetched in the browser and centered on the code.
	 * @default ""
	 */
	logoPath?: string;

	/**
	 * Color of the rectangle behind the logo; `""` uses `backgroundColor`.
	 * @default ""
	 */
	logoBackgroundColor?: string;

	/**
	 * Space between the logo and the edge of its background rectangle, in modules.
	 * @default 1
	 */
	logoPadding?: number;

	/**
	 * Logo width and height in percent of the QR code size.
	 * @default 15
	 */
	logoSize?: number;

	/**
	 * File format of the generated download URL.
	 * @default "svg"
	 */
	downloadUrlFileFormat?: DownloadFileFormat;

	/**
	 * Rounds the corners of the background.
	 * @default false
	 */
	hasBackgroundRoundedEdges?: boolean;

	/**
	 * Leaves a gap between modules; connected shapes lose their bridges.
	 * @default false
	 */
	hasGappedModules?: boolean;

	/**
	 * Lets the SVG scale to its container (`viewBox` only, no `width`/`height` attributes).
	 * @default false
	 */
	isResponsive?: boolean;

	/**
	 * Hides the code (rendering the `loading` snippet instead) until the logo from `logoPath` has loaded (or failed to
	 * load).
	 * @default false
	 */
	shouldWaitForLogo?: boolean;

	/**
	 * Removes the modules behind the logo background rectangle (the anchors are never removed).
	 * @default true
	 */
	shouldRemoveModulesBehindLogo?: boolean;

	/**
	 * Prepends a UTF-8 byte order mark when the data is not pure ASCII (helps some older scanners).
	 * @default false
	 */
	shouldPrependUtf8Bom?: boolean;

	/**
	 * Generates a download URL in `downloadUrlFileFormat`, exposed through `downloadUrl` and `onDownloadUrlGenerated`.
	 * Turning it off revokes the current URL and resets `downloadUrl` to `undefined`.
	 * @default false
	 */
	shouldGenerateDownloadUrl?: boolean;

	/**
	 * `id` of the rendered `<svg>`, also used as the prefix of its gradient ids (`<id>-gradient-…`), so several codes
	 * on one page never share a gradient id. Must start with a letter followed by letters, digits, `_` or `-`
	 * (at most 64 characters); any other value fails the generation (`onQrCodeGenerationFailed`). `undefined` (or
	 * `null`) renders no `id` and keeps deterministic hash-based gradient ids.
	 * @default undefined
	 */
	id?: string;

	/**
	 * Accessible name of the QR code: the `<svg>` always has `role="img"` and an `aria-label` of `title`, or
	 * `"QR code"` when `title` is `undefined`, `null`, `""` or whitespace only; any other `title` renders as given (not
	 * trimmed), also as its `<title>`. At most 512 characters; a longer or non-string value fails the generation
	 * (`onQrCodeGenerationFailed`).
	 * @default undefined
	 */
	title?: string;

	/**
	 * Error correction level; `undefined` resolves to `"H"` when a logo is set (`logoInBase64` or `logoPath`),
	 * else `"M"`.
	 * @default undefined
	 */
	errorCorrectionLevel?: ErrorCorrectionLevel;

	/**
	 * Background gradient; overrides `backgroundColor` for the background (the logo background keeps the color).
	 * @default undefined
	 */
	backgroundGradient?: Gradient;

	/**
	 * Foreground gradient for the modules and the anchors; explicit anchor colors win over it.
	 * @default undefined
	 */
	gradient?: Gradient;

	/**
	 * Modules color; `undefined` uses `color`.
	 * @default undefined
	 */
	modulesColor?: string;

	/**
	 * Outer frame color of the three anchors; `undefined` uses `gradient`, else `modulesColor`, else `color`.
	 * @default undefined
	 */
	anchorsOuterColor?: string;

	/**
	 * Inner core color of the three anchors; `undefined` falls back to the outer color.
	 * @default undefined
	 */
	anchorsInnerColor?: string;

	/**
	 * Per-anchor colors (`topLeft`, `topRight`, `bottomLeft`, each `{ outer?, inner? }`); win over
	 * `anchorsOuterColor` and `anchorsInnerColor`.
	 * @default undefined
	 */
	anchorsColors?: AnchorsColors;

	/**
	 * Shape of the data modules; `undefined` uses `shape`.
	 * @default undefined
	 */
	modulesShape?: ModulesShape;

	/**
	 * Shape of the outer 7×7 frame of the anchors; `undefined` uses `shape`. `"circle"` only scans reliably with
	 * `anchorsInnerShape` `"circle"`; any other inner shape logs a scannability warning.
	 * @default undefined
	 */
	anchorsOuterShape?: AnchorsOuterShape;

	/**
	 * Shape of the inner 3×3 core of the anchors; `undefined` uses `shape`. `"circle"` is a true circle inside the
	 * `"circle"` frame and a slightly squarer disc inside every other frame.
	 * @default undefined
	 */
	anchorsInnerShape?: AnchorsInnerShape;

	/**
	 * Width in pixels; `undefined` uses `size`.
	 * @default undefined
	 */
	width?: number;

	/**
	 * Height in pixels; `undefined` uses `size`.
	 * @default undefined
	 */
	height?: number;

	/**
	 * Logo width in percent of the QR code width; `undefined` uses `logoSize`.
	 * @default undefined
	 */
	logoWidth?: number;

	/**
	 * Logo height in percent of the QR code height; `undefined` uses `logoSize`.
	 * @default undefined
	 */
	logoHeight?: number;

	/**
	 * Rendered instead of the code when the generation fails; receives the error message.
	 * @default undefined
	 */
	failed?: Snippet<[string]>;

	/**
	 * Rendered instead of the code while `shouldWaitForLogo` hides it.
	 * @default undefined
	 */
	loading?: Snippet;

	/**
	 * Called with `{ url, fileFormat }` when a new download URL is generated (`shouldGenerateDownloadUrl` is `true`),
	 * `fileFormat` being the format the URL was generated in. The previous URL is revoked at that moment.
	 * @default undefined
	 */
	onDownloadUrlGenerated?: DownloadUrlGeneratedCallback;

	/**
	 * Called with the reason when the download URL could not be generated (including a browser that cannot encode
	 * `downloadUrlFileFormat`), or when the QR code generation failed after a download URL was generated (that URL is
	 * then revoked and `downloadUrl` reset to `undefined`).
	 * @default undefined
	 */
	onDownloadUrlGenerationFailed?: DownloadUrlGenerationFailedCallback;

	/**
	 * Called once per new rendered QR code with `{ version, errorCorrectionLevel, mode }`, the encoding actually used.
	 * @default undefined
	 */
	onQrCodeGenerated?: QrCodeGeneratedCallback;

	/**
	 * Called with the reason when the QR code could not be generated (invalid prop, data too long or containing a lone
	 * UTF-16 surrogate, invalid `id`, …).
	 * @default undefined
	 */
	onQrCodeGenerationFailed?: QrCodeGenerationFailedCallback;

	/**
	 * Called instead of `onQrCodeGenerated` for the first render that includes the logo loaded from `logoPath`; same
	 * argument.
	 * @default undefined
	 */
	onQrCodeRegeneratedWithLogo?: QrCodeGeneratedCallback;
}

/** Root `<svg>` attributes the component always sets itself. */
type ControlledSvgAttribute =
	"aria-label" | "children" | "color" | "height" | "id" | "role" | "title" | "version" | "viewBox" | "width" | "xmlns";

/**
 * Props of the `QRCode` component: its own props, plus any other `<svg>` attribute (`class`, `style`, `data-*`,
 * `aria-describedby`, event handlers, …), forwarded to the rendered `<svg>`.
 */
interface QrCodeProps
	extends QrCodeOwnProps, Omit<SVGAttributes<SVGSVGElement>, ControlledSvgAttribute | keyof QrCodeOwnProps> {}

export type {
	AnchorColors,
	AnchorPosition,
	AnchorsColors,
	AnchorsInnerShape,
	AnchorsOuterShape,
	DownloadUrlGeneratedCallback,
	DownloadUrlGeneratedDetail,
	DownloadUrlGenerationFailedCallback,
	EncodingMode,
	ErrorCorrectionLevel,
	Gradient,
	GradientColorStop,
	ModulesShape,
	QrCodeGeneratedCallback,
	QrCodeGeneratedDetail,
	QrCodeGenerationFailedCallback,
	QrCodeProps,
	Shape,
	TypeNumber,
};

export { ANCHOR_POSITIONS, ANCHORS_INNER_SHAPES, ANCHORS_OUTER_SHAPES, MODULES_SHAPES, SHAPES };
