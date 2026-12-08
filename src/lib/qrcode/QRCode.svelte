<!--
@component
### QR Code Generator Component

Renders `data` as an SVG QR code labeled for assistive technology (`role="img"`, `aria-label` from `title`, else
"QR code"). Every prop is reactive: changing any of them regenerates the code. Fallback props (`modulesColor`,
`width`, `logoWidth`, …) follow their source prop until they are set. Every optional prop's default is exported as
`DEFAULT_QR_CODE_PROPS`.

&nbsp;

Usage:
```svelte
<QRCode title="Example website" data="https://example.com" size={256} />
<QRCode
	data="https://example.com"
	downloadUrlFileFormat="png"
	logoPath="/logo.svg"
	shape="circle"
	shouldGenerateDownloadUrl
	on:downloadUrlGenerated={handleDownloadUrlGenerated} />
```

&nbsp;

@event qrCodeGenerated {QrCodeGeneratedDetail} - A QR code is rendered (fired once per new result); `event.detail` is `{ version, errorCorrectionLevel, mode }`, the encoding actually used.
@event qrCodeRegeneratedWithLogo {QrCodeGeneratedDetail} - Fired instead of `qrCodeGenerated` for the first render that includes the logo loaded from `logoPath`; same detail.
@event qrCodeGenerationFailed {string} - The QR code could not be generated (invalid prop, data too long or containing a lone UTF-16 surrogate, invalid `id`, …); `event.detail` is the message.
@event downloadUrlGenerated {DownloadUrlGeneratedDetail} - A `blob:` URL, when `shouldGenerateDownloadUrl` is `true`; `event.detail` is `{ url, fileFormat }`, `fileFormat` being the format the URL was generated in. The previous URL is revoked when a new one is dispatched, when a later generation fails, and when the component is destroyed.
@event downloadUrlGenerationFailed {string} - The download URL could not be generated (including a browser that cannot encode `downloadUrlFileFormat`), or the QR code generation failed after a download URL was dispatched (that URL is then revoked); `event.detail` is the message.
-->

<script lang="ts">
	import type {
		AnchorsColors,
		AnchorsInnerShape,
		AnchorsOuterShape,
		DownloadUrlGeneratedDetail,
		ErrorCorrectionLevel,
		Gradient,
		ModulesShape,
		QrCodeGeneratedDetail,
		Shape,
		TypeNumber,
	} from "./types.js";
	import type { BuildResult } from "./build.js";
	import type { DownloadFileFormat } from "./download.js";

	import { createEventDispatcher, onDestroy, onMount, tick } from "svelte";

	import { DEFAULT_QR_CODE_PROPS } from "./defaults.js";
	import { buildQrCode } from "./build.js";
	import { createDownloadUrl } from "./download.js";
	import { fetchLogoDataUrl } from "./fetch-logo.js";

	interface FetchedLogo {
		dataUrl: string;
		path: string;
	}

	/** Text or URL encoded in the QR code; a lone UTF-16 surrogate fails the generation. **Required.** */
	export let data: string;

	/**
	 * QR Code version (1–40), or `0` for the smallest version that fits the data. Generation fails when the data
	 * does not fit the requested version.
	 * @default 0
	 */
	export let typeNumber: TypeNumber = DEFAULT_QR_CODE_PROPS.typeNumber;

	/**
	 * Background color (any CSS color).
	 * @default "#ffffff"
	 */
	export let backgroundColor = DEFAULT_QR_CODE_PROPS.backgroundColor;

	/**
	 * Foreground color, used by the modules and anchors that have no color of their own.
	 * @default "#000000"
	 */
	export let color = DEFAULT_QR_CODE_PROPS.color;

	/**
	 * Shape shortcut applied to the modules and both anchor layers unless `modulesShape`, `anchorsOuterShape` or
	 * `anchorsInnerShape` is set.
	 * @default "square"
	 */
	export let shape: Shape = DEFAULT_QR_CODE_PROPS.shape;

	/**
	 * Quiet zone around the code, in modules (`0` allowed; the QR specification recommends 4).
	 * @default 1
	 */
	export let padding = DEFAULT_QR_CODE_PROPS.padding;

	/**
	 * Width and height in pixels.
	 * @default 256
	 */
	export let size = DEFAULT_QR_CODE_PROPS.size;

	/**
	 * Logo as a `data:image/…` URL. Takes precedence over `logoPath` and renders immediately, without a fetch.
	 * @default ""
	 */
	export let logoInBase64 = DEFAULT_QR_CODE_PROPS.logoInBase64;

	/**
	 * URL or path of a logo image, fetched in the browser and centered on the code.
	 * @default ""
	 */
	export let logoPath = DEFAULT_QR_CODE_PROPS.logoPath;

	/**
	 * Color of the rectangle behind the logo; `""` uses `backgroundColor`.
	 * @default ""
	 */
	export let logoBackgroundColor = DEFAULT_QR_CODE_PROPS.logoBackgroundColor;

	/**
	 * Space between the logo and the edge of its background rectangle, in modules.
	 * @default 1
	 */
	export let logoPadding = DEFAULT_QR_CODE_PROPS.logoPadding;

	/**
	 * Logo width and height in percent of the QR code size.
	 * @default 15
	 */
	export let logoSize = DEFAULT_QR_CODE_PROPS.logoSize;

	/**
	 * File format of the dispatched download URL.
	 * @default "svg"
	 */
	export let downloadUrlFileFormat: DownloadFileFormat = DEFAULT_QR_CODE_PROPS.downloadUrlFileFormat;

	/**
	 * Rounds the corners of the background.
	 * @default false
	 */
	export let hasBackgroundRoundedEdges = DEFAULT_QR_CODE_PROPS.hasBackgroundRoundedEdges;

	/**
	 * Leaves a gap between modules; connected shapes lose their bridges.
	 * @default false
	 */
	export let hasGappedModules = DEFAULT_QR_CODE_PROPS.hasGappedModules;

	/**
	 * Lets the SVG scale to its container (`viewBox` only, no `width`/`height` attributes).
	 * @default false
	 */
	export let isResponsive = DEFAULT_QR_CODE_PROPS.isResponsive;

	/**
	 * Hides the code until the logo from `logoPath` has loaded (or failed to load).
	 * @default false
	 */
	export let shouldWaitForLogo = DEFAULT_QR_CODE_PROPS.shouldWaitForLogo;

	/**
	 * Removes the modules behind the logo background rectangle (the anchors are never removed).
	 * @default true
	 */
	export let shouldRemoveModulesBehindLogo = DEFAULT_QR_CODE_PROPS.shouldRemoveModulesBehindLogo;

	/**
	 * Prepends a UTF-8 byte order mark when the data is not pure ASCII (helps some older scanners).
	 * @default false
	 */
	export let shouldPrependUtf8Bom = DEFAULT_QR_CODE_PROPS.shouldPrependUtf8Bom;

	/**
	 * Generates a download URL in `downloadUrlFileFormat` and dispatches it with `downloadUrlGenerated`.
	 * @default false
	 */
	export let shouldGenerateDownloadUrl = DEFAULT_QR_CODE_PROPS.shouldGenerateDownloadUrl;

	/**
	 * `id` of the rendered `<svg>`, also used as the prefix of its gradient ids (`<id>-gradient-…`), so several codes
	 * on one page never share a gradient id. Must start with a letter followed by letters, digits, `_` or `-`
	 * (at most 64 characters); any other value fails the generation (`qrCodeGenerationFailed`). `undefined` (or
	 * `null`) renders no `id` and keeps deterministic hash-based gradient ids.
	 * @default undefined
	 */
	export let id: string | undefined = DEFAULT_QR_CODE_PROPS.id;

	/**
	 * Accessible name of the QR code: the `<svg>` always has `role="img"` and an `aria-label` of `title`, or
	 * `"QR code"` when `title` is `undefined`, `null`, `""` or whitespace only; any other `title` renders as given (not
	 * trimmed), also as its `<title>`. At most 512 characters; a longer or non-string value fails the generation
	 * (`qrCodeGenerationFailed`).
	 * @default undefined
	 */
	export let title: string | undefined = DEFAULT_QR_CODE_PROPS.title;

	/**
	 * Error correction level; `undefined` resolves to `"H"` when a logo is set (`logoInBase64` or `logoPath`),
	 * else `"M"`.
	 * @default undefined
	 */
	export let errorCorrectionLevel: ErrorCorrectionLevel | undefined = DEFAULT_QR_CODE_PROPS.errorCorrectionLevel;

	/**
	 * Background gradient; overrides `backgroundColor` for the background (the logo background keeps the color).
	 * @default undefined
	 */
	export let backgroundGradient: Gradient | undefined = DEFAULT_QR_CODE_PROPS.backgroundGradient;

	/**
	 * Foreground gradient for the modules and the anchors; explicit anchor colors win over it.
	 * @default undefined
	 */
	export let gradient: Gradient | undefined = DEFAULT_QR_CODE_PROPS.gradient;

	/**
	 * Modules color; `undefined` uses `color`.
	 * @default undefined
	 */
	export let modulesColor: string | undefined = DEFAULT_QR_CODE_PROPS.modulesColor;

	/**
	 * Outer frame color of the three anchors; `undefined` uses `gradient`, else `modulesColor`, else `color`.
	 * @default undefined
	 */
	export let anchorsOuterColor: string | undefined = DEFAULT_QR_CODE_PROPS.anchorsOuterColor;

	/**
	 * Inner core color of the three anchors; `undefined` falls back to the outer color.
	 * @default undefined
	 */
	export let anchorsInnerColor: string | undefined = DEFAULT_QR_CODE_PROPS.anchorsInnerColor;

	/**
	 * Per-anchor colors (`topLeft`, `topRight`, `bottomLeft`, each `{ outer?, inner? }`); win over
	 * `anchorsOuterColor` and `anchorsInnerColor`.
	 * @default undefined
	 */
	export let anchorsColors: AnchorsColors | undefined = DEFAULT_QR_CODE_PROPS.anchorsColors;

	/**
	 * Shape of the data modules; `undefined` uses `shape`.
	 * @default undefined
	 */
	export let modulesShape: ModulesShape | undefined = DEFAULT_QR_CODE_PROPS.modulesShape;

	/**
	 * Shape of the outer 7×7 frame of the anchors; `undefined` uses `shape`. `"circle"` only scans reliably with
	 * `anchorsInnerShape` `"circle"`; any other inner shape logs a scannability warning.
	 * @default undefined
	 */
	export let anchorsOuterShape: AnchorsOuterShape | undefined = DEFAULT_QR_CODE_PROPS.anchorsOuterShape;

	/**
	 * Shape of the inner 3×3 core of the anchors; `undefined` uses `shape`. `"circle"` is a true circle inside the
	 * `"circle"` frame and a slightly squarer disc inside every other frame.
	 * @default undefined
	 */
	export let anchorsInnerShape: AnchorsInnerShape | undefined = DEFAULT_QR_CODE_PROPS.anchorsInnerShape;

	/**
	 * Width in pixels; `undefined` uses `size`.
	 * @default undefined
	 */
	export let width: number | undefined = DEFAULT_QR_CODE_PROPS.width;

	/**
	 * Height in pixels; `undefined` uses `size`.
	 * @default undefined
	 */
	export let height: number | undefined = DEFAULT_QR_CODE_PROPS.height;

	/**
	 * Logo width in percent of the QR code width; `undefined` uses `logoSize`.
	 * @default undefined
	 */
	export let logoWidth: number | undefined = DEFAULT_QR_CODE_PROPS.logoWidth;

	/**
	 * Logo height in percent of the QR code height; `undefined` uses `logoSize`.
	 * @default undefined
	 */
	export let logoHeight: number | undefined = DEFAULT_QR_CODE_PROPS.logoHeight;

	const dispatch = createEventDispatcher<{
		/** Fired with a `blob:` URL of the QR code and the file format it was generated in. */
		downloadUrlGenerated: DownloadUrlGeneratedDetail;
		/**
		 * Fired with the reason the download URL could not be generated, or when a generation fails after a URL was
		 * dispatched (that URL is revoked).
		 */
		downloadUrlGenerationFailed: string;
		/** Fired once per new successfully rendered QR code, with the version, level and mode actually used. */
		qrCodeGenerated: QrCodeGeneratedDetail;
		/** Fired with the reason the QR code could not be generated. */
		qrCodeGenerationFailed: string;
		/** Fired instead of `qrCodeGenerated` for the first render that includes the logo fetched from `logoPath`. */
		qrCodeRegeneratedWithLogo: QrCodeGeneratedDetail;
	}>();

	let downloadController: AbortController | undefined;
	let downloadRequestKey = "";
	let downloadUrl = "";
	let failedLogoPath = "";
	let fetchedLogo: FetchedLogo = { dataUrl: "", path: "" };
	let handledErrorMessage = "";
	let handledSvg = "";
	let handledWarnings = "";
	let isMounted = false;
	let logoController: AbortController | undefined;
	let requestedLogoPath = "";
	let shouldAnnounceFetchedLogo = false;

	/**
	 * Fetches the logo from `path` and stores it, unless a newer request or the destroy aborted it.
	 * @param path - Logo URL or path.
	 * @param controller - Controller of this request.
	 */
	async function loadLogo(path: string, controller: AbortController): Promise<void> {
		try {
			const DATA_URL = await fetchLogoDataUrl(path, controller.signal);

			if (controller.signal.aborted) return;

			fetchedLogo = { dataUrl: DATA_URL, path };
			shouldAnnounceFetchedLogo = true;
		} catch (error) {
			if (controller.signal.aborted) return;

			console.error(`QRCode: failed to load the logo "${path}", rendering without it:`, error);
			failedLogoPath = path;
		}
	}

	/**
	 * Starts, aborts or skips the logo fetch for the current `logoPath` / `logoInBase64`.
	 * @param path - Current `logoPath`.
	 * @param base64 - Current `logoInBase64` (wins over `path`).
	 */
	function syncLogo(path: string, base64: string): void {
		const TARGET_PATH = !base64 && path ? path : "";

		if (TARGET_PATH === requestedLogoPath) return;

		logoController?.abort();
		logoController = undefined;
		requestedLogoPath = TARGET_PATH;

		if (TARGET_PATH === "" || TARGET_PATH === fetchedLogo.path) return;

		const CONTROLLER = new AbortController();

		failedLogoPath = "";
		logoController = CONTROLLER;
		void loadLogo(TARGET_PATH, CONTROLLER);
	}

	/**
	 * Dispatches the outcome of a new build result and logs new warnings; repeated identical results are ignored.
	 * @param currentResult - Latest build result.
	 * @param logoState - Logo state the outcome depends on.
	 * @param logoState.isFetchedLogoRendered - Whether the result renders the logo fetched from `logoPath`.
	 * @param logoState.shouldAnnounceFetchedLogo - Whether the fetched logo still has to be announced with
	 * `qrCodeRegeneratedWithLogo`.
	 */
	function handleResult(
		currentResult: BuildResult,
		logoState: { isFetchedLogoRendered: boolean; shouldAnnounceFetchedLogo: boolean },
	): void {
		if (!currentResult.isSuccess) {
			if (currentResult.errorMessage === handledErrorMessage) return;

			handledErrorMessage = currentResult.errorMessage;
			handledSvg = "";
			console.error("QRCode: failed to generate the QR code:", currentResult.errorMessage);
			dispatch("qrCodeGenerationFailed", currentResult.errorMessage);

			return;
		}

		if (currentResult.svg === handledSvg) return;

		handledSvg = currentResult.svg;
		handledErrorMessage = "";

		const WARNINGS = currentResult.warnings.join("\n");

		if (WARNINGS !== handledWarnings) {
			handledWarnings = WARNINGS;
			currentResult.warnings.forEach((warning) => console.warn(`QRCode: ${warning}`));
		}

		const DETAIL: QrCodeGeneratedDetail = {
			errorCorrectionLevel: currentResult.errorCorrectionLevel,
			mode: currentResult.mode,
			version: currentResult.version,
		};

		if (logoState.shouldAnnounceFetchedLogo && logoState.isFetchedLogoRendered) {
			shouldAnnounceFetchedLogo = false;
			dispatch("qrCodeRegeneratedWithLogo", DETAIL);

			return;
		}

		dispatch("qrCodeGenerated", DETAIL);
	}

	/**
	 * Revokes the last dispatched download URL.
	 */
	function revokeDownloadUrl(): void {
		if (downloadUrl === "") return;

		URL.revokeObjectURL(downloadUrl);
		downloadUrl = "";
	}

	/**
	 * Converts the SVG and dispatches the download URL, unless a newer request or the destroy aborted it.
	 * @param options - Conversion options.
	 * @param options.controller - Controller of this conversion.
	 * @param options.fileFormat - Output file format.
	 * @param options.height - Output height in pixels.
	 * @param options.svg - Fixed-size SVG.
	 * @param options.width - Output width in pixels.
	 */
	async function generateDownloadUrl(options: {
		controller: AbortController;
		fileFormat: DownloadFileFormat;
		height: number;
		svg: string;
		width: number;
	}): Promise<void> {
		const { controller, fileFormat, height, svg, width } = options;

		try {
			const URL_OBJECT = await createDownloadUrl({ fileFormat, height, signal: controller.signal, svg, width });

			if (controller.signal.aborted) {
				URL.revokeObjectURL(URL_OBJECT);

				return;
			}

			revokeDownloadUrl();
			downloadUrl = URL_OBJECT;
			dispatch("downloadUrlGenerated", { fileFormat, url: URL_OBJECT });
		} catch (error) {
			if (controller.signal.aborted) return;

			const MESSAGE = error instanceof Error ? error.message : String(error);

			console.error("QRCode: failed to generate the download URL:", error);
			dispatch("downloadUrlGenerationFailed", MESSAGE);
		}
	}

	/**
	 * Withdraws the dispatched download URL after a failed generation: revokes it and reports the failure.
	 * @param errorMessage - Reason the generation failed.
	 */
	function withdrawDownloadUrl(errorMessage: string): void {
		if (downloadUrl === "") return;

		revokeDownloadUrl();
		dispatch(
			"downloadUrlGenerationFailed",
			`The QR code generation failed, so the previous download URL was revoked: ${errorMessage}`,
		);
	}

	/**
	 * Starts a download URL conversion when the download SVG or the file format changed; aborts the previous one.
	 * A failed generation also withdraws the last dispatched URL.
	 * @param currentResult - Latest build result.
	 * @param shouldGenerate - Current `shouldGenerateDownloadUrl`.
	 * @param fileFormat - Current `downloadUrlFileFormat`.
	 */
	function syncDownloadUrl(currentResult: BuildResult, shouldGenerate: boolean, fileFormat: DownloadFileFormat): void {
		if (!currentResult.isSuccess) {
			downloadRequestKey = "";
			downloadController?.abort();
			downloadController = undefined;
			withdrawDownloadUrl(currentResult.errorMessage);

			return;
		}

		const DOWNLOAD_SVG = shouldGenerate ? currentResult.downloadSvg : undefined;
		const REQUEST_KEY = DOWNLOAD_SVG == null ? "" : `${fileFormat}\n${DOWNLOAD_SVG}`;

		if (REQUEST_KEY === downloadRequestKey) return;

		downloadRequestKey = REQUEST_KEY;
		downloadController?.abort();
		downloadController = undefined;

		if (DOWNLOAD_SVG == null) return;

		const CONTROLLER = new AbortController();

		downloadController = CONTROLLER;
		void generateDownloadUrl({
			controller: CONTROLLER,
			fileFormat,
			height: currentResult.height,
			svg: DOWNLOAD_SVG,
			width: currentResult.width,
		});
	}

	$: if (isMounted) syncLogo(logoPath, logoInBase64);

	$: fetchedLogoDataUrl = fetchedLogo.path === logoPath ? fetchedLogo.dataUrl : "";

	$: result = buildQrCode(
		{
			anchorsColors,
			anchorsInnerColor,
			anchorsInnerShape,
			anchorsOuterColor,
			anchorsOuterShape,
			backgroundColor,
			backgroundGradient,
			color,
			data,
			errorCorrectionLevel,
			gradient,
			hasBackgroundRoundedEdges,
			hasGappedModules,
			height,
			id,
			isResponsive,
			logoBackgroundColor,
			logoHeight,
			logoInBase64,
			logoPadding,
			logoPath,
			logoSize,
			logoWidth,
			modulesColor,
			modulesShape,
			padding,
			shape,
			shouldGenerateDownloadUrl,
			shouldPrependUtf8Bom,
			shouldRemoveModulesBehindLogo,
			size,
			title,
			typeNumber,
			width,
		},
		fetchedLogoDataUrl,
	);

	$: isWaitingForLogo = shouldWaitForLogo && Boolean(logoPath) && !logoInBase64;
	$: isVisible = !isWaitingForLogo || fetchedLogo.path === logoPath || failedLogoPath === logoPath;
	$: isFetchedLogoRendered = !logoInBase64 && fetchedLogoDataUrl !== "";

	$: if (isMounted && isVisible) handleResult(result, { isFetchedLogoRendered, shouldAnnounceFetchedLogo });

	$: if (isMounted && isVisible) syncDownloadUrl(result, shouldGenerateDownloadUrl, downloadUrlFileFormat);

	onMount(() => {
		let isDestroyed = false;

		// After the constructor returns, so listeners added with `component.$on` also receive the first result
		void tick().then(() => {
			if (!isDestroyed) isMounted = true;
		});

		return () => {
			isDestroyed = true;
		};
	});

	onDestroy(() => {
		logoController?.abort();
		downloadController?.abort();
		revokeDownloadUrl();
	});
</script>

{#if isVisible && result.isSuccess}
	<!-- The renderer escapes every interpolated prop value, so the markup is safe to inject -->
	<!-- eslint-disable-next-line svelte/no-at-html-tags -->
	{@html result.svg}
{/if}
