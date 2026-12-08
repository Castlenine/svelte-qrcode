<!--
@component
### QR Code Generator Component

Renders `data` as an SVG QR code labeled for assistive technology (`role="img"`, `aria-label` from `title`, else
"QR code"). Every prop is reactive: changing any of them regenerates the code. Fallback props (`modulesColor`,
`width`, `logoWidth`, …) follow their source prop until they are set. Every optional prop's default is exported as
`DEFAULT_QR_CODE_PROPS`. Outcomes are reported through the `on…` callback props, the current download URL through
`bind:downloadUrl` (`undefined` until one is issued); the `loading` snippet renders while `shouldWaitForLogo` hides the code, the `failed` snippet
(with the error message) when the generation fails. Any other attribute (`class`, `style`, `data-*`,
`aria-describedby`, event handlers, …) is forwarded to the `<svg>`; the attributes the component controls win.

&nbsp;

Usage:
```svelte
<QRCode class="qr-code" title="Example website" data="https://example.com" size={256} />
<QRCode
	bind:downloadUrl
	data="https://example.com"
	downloadUrlFileFormat="png"
	logoPath="/logo.svg"
	shape="circle"
	shouldGenerateDownloadUrl
	shouldWaitForLogo
	onQrCodeGenerated={handleQrCodeGenerated}
	onQrCodeGenerationFailed={handleQrCodeGenerationFailed}>
	{#snippet loading()}<p>Loading the logo…</p>{/snippet}
	{#snippet failed(message)}<p>{message}</p>{/snippet}
</QRCode>
```
-->
<svelte:options runes />

<script lang="ts">
	import type { BuildResult } from "./build.js";
	import type { DownloadFileFormat } from "./download.js";
	import type { QrCodeGeneratedDetail, QrCodeProps } from "./types.js";

	import { untrack } from "svelte";

	import { DEFAULT_QR_CODE_PROPS } from "./defaults.js";
	import { buildQrCode } from "./build.js";
	import { createDownloadUrl } from "./download.js";
	import { fetchLogoDataUrl } from "./fetch-logo.js";

	interface FetchedLogo {
		dataUrl: string;
		path: string;
	}

	let {
		data,
		downloadUrl = $bindable(),
		typeNumber = DEFAULT_QR_CODE_PROPS.typeNumber,
		backgroundColor = DEFAULT_QR_CODE_PROPS.backgroundColor,
		color = DEFAULT_QR_CODE_PROPS.color,
		shape = DEFAULT_QR_CODE_PROPS.shape,
		padding = DEFAULT_QR_CODE_PROPS.padding,
		size = DEFAULT_QR_CODE_PROPS.size,
		logoInBase64 = DEFAULT_QR_CODE_PROPS.logoInBase64,
		logoPath = DEFAULT_QR_CODE_PROPS.logoPath,
		logoBackgroundColor = DEFAULT_QR_CODE_PROPS.logoBackgroundColor,
		logoPadding = DEFAULT_QR_CODE_PROPS.logoPadding,
		logoSize = DEFAULT_QR_CODE_PROPS.logoSize,
		downloadUrlFileFormat = DEFAULT_QR_CODE_PROPS.downloadUrlFileFormat,
		hasBackgroundRoundedEdges = DEFAULT_QR_CODE_PROPS.hasBackgroundRoundedEdges,
		hasGappedModules = DEFAULT_QR_CODE_PROPS.hasGappedModules,
		isResponsive = DEFAULT_QR_CODE_PROPS.isResponsive,
		shouldWaitForLogo = DEFAULT_QR_CODE_PROPS.shouldWaitForLogo,
		shouldRemoveModulesBehindLogo = DEFAULT_QR_CODE_PROPS.shouldRemoveModulesBehindLogo,
		shouldPrependUtf8Bom = DEFAULT_QR_CODE_PROPS.shouldPrependUtf8Bom,
		shouldGenerateDownloadUrl = DEFAULT_QR_CODE_PROPS.shouldGenerateDownloadUrl,
		id = DEFAULT_QR_CODE_PROPS.id,
		title = DEFAULT_QR_CODE_PROPS.title,
		errorCorrectionLevel = DEFAULT_QR_CODE_PROPS.errorCorrectionLevel,
		backgroundGradient = DEFAULT_QR_CODE_PROPS.backgroundGradient,
		gradient = DEFAULT_QR_CODE_PROPS.gradient,
		modulesColor = DEFAULT_QR_CODE_PROPS.modulesColor,
		anchorsOuterColor = DEFAULT_QR_CODE_PROPS.anchorsOuterColor,
		anchorsInnerColor = DEFAULT_QR_CODE_PROPS.anchorsInnerColor,
		anchorsColors = DEFAULT_QR_CODE_PROPS.anchorsColors,
		modulesShape = DEFAULT_QR_CODE_PROPS.modulesShape,
		anchorsOuterShape = DEFAULT_QR_CODE_PROPS.anchorsOuterShape,
		anchorsInnerShape = DEFAULT_QR_CODE_PROPS.anchorsInnerShape,
		width = DEFAULT_QR_CODE_PROPS.width,
		height = DEFAULT_QR_CODE_PROPS.height,
		logoWidth = DEFAULT_QR_CODE_PROPS.logoWidth,
		logoHeight = DEFAULT_QR_CODE_PROPS.logoHeight,
		failed = undefined,
		loading = undefined,
		onDownloadUrlGenerated = undefined,
		onDownloadUrlGenerationFailed = undefined,
		onQrCodeGenerated = undefined,
		onQrCodeGenerationFailed = undefined,
		onQrCodeRegeneratedWithLogo = undefined,
		...restAttributes
	}: QrCodeProps = $props();

	let failedLogoPath = $state.raw("");
	let fetchedLogo = $state.raw<FetchedLogo>({ dataUrl: "", path: "" });

	const FETCHED_LOGO_DATA_URL = $derived(fetchedLogo.path === logoPath ? fetchedLogo.dataUrl : "");

	const RESULT = $derived(
		buildQrCode(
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
			FETCHED_LOGO_DATA_URL,
		),
	);

	const IS_WAITING_FOR_LOGO = $derived(shouldWaitForLogo && Boolean(logoPath) && !logoInBase64);
	const IS_VISIBLE = $derived(!IS_WAITING_FOR_LOGO || fetchedLogo.path === logoPath || failedLogoPath === logoPath);
	const IS_FETCHED_LOGO_RENDERED = $derived(!logoInBase64 && FETCHED_LOGO_DATA_URL !== "");

	// Bookkeeping read only inside `untrack` or async code, so it never becomes an effect dependency
	let downloadController: AbortController | undefined;
	let downloadRequestKey = "";
	let handledErrorMessage = "";
	let handledSvg = "";
	let handledWarnings = "";
	let issuedDownloadUrl = "";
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

			shouldAnnounceFetchedLogo = true;
			fetchedLogo = { dataUrl: DATA_URL, path };
		} catch (error) {
			if (controller.signal.aborted) return;

			console.error(`QRCode: failed to load the logo "${path}", rendering without it:`, error);
			failedLogoPath = path;
		}
	}

	/**
	 * Reports the outcome of a new build result through the callback props and logs new warnings; repeated identical
	 * results are ignored.
	 * @param currentResult - Latest build result.
	 * @param isFetchedLogoRendered - Whether the result renders the logo fetched from `logoPath`; the first such
	 * result is reported with `onQrCodeRegeneratedWithLogo` instead of `onQrCodeGenerated`.
	 */
	function handleResult(currentResult: BuildResult, isFetchedLogoRendered: boolean): void {
		if (!currentResult.isSuccess) {
			if (currentResult.errorMessage === handledErrorMessage) return;

			handledErrorMessage = currentResult.errorMessage;
			handledSvg = "";
			console.error("QRCode: failed to generate the QR code:", currentResult.errorMessage);
			onQrCodeGenerationFailed?.(currentResult.errorMessage);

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

		if (shouldAnnounceFetchedLogo && isFetchedLogoRendered) {
			shouldAnnounceFetchedLogo = false;
			onQrCodeRegeneratedWithLogo?.(DETAIL);

			return;
		}

		onQrCodeGenerated?.(DETAIL);
	}

	/**
	 * Revokes the last issued download URL. Leaves `downloadUrl` untouched, so it is safe in a teardown.
	 */
	function revokeDownloadUrl(): void {
		if (issuedDownloadUrl === "") return;

		URL.revokeObjectURL(issuedDownloadUrl);
		issuedDownloadUrl = "";
	}

	/**
	 * Aborts the pending download URL conversion, if any, and forgets its request.
	 */
	function abortDownloadUrlConversion(): void {
		downloadRequestKey = "";
		downloadController?.abort();
		downloadController = undefined;
	}

	/**
	 * Converts the SVG and publishes the download URL, unless a newer request or the destroy aborted it.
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
			issuedDownloadUrl = URL_OBJECT;
			downloadUrl = URL_OBJECT;
			onDownloadUrlGenerated?.({ fileFormat, url: URL_OBJECT });
		} catch (error) {
			if (controller.signal.aborted) return;

			const MESSAGE = error instanceof Error ? error.message : String(error);

			console.error("QRCode: failed to generate the download URL:", error);
			onDownloadUrlGenerationFailed?.(MESSAGE);
		}
	}

	/**
	 * Withdraws the issued download URL after a failed generation: revokes it, resets `downloadUrl` and reports the
	 * failure.
	 * @param errorMessage - Reason the generation failed.
	 */
	function withdrawDownloadUrl(errorMessage: string): void {
		if (issuedDownloadUrl === "") return;

		revokeDownloadUrl();
		downloadUrl = undefined;
		onDownloadUrlGenerationFailed?.(
			`The QR code generation failed, so the previous download URL was revoked: ${errorMessage}`,
		);
	}

	/**
	 * Stops generating download URLs (`shouldGenerateDownloadUrl` turned off): aborts the pending conversion, revokes
	 * the issued URL and resets `downloadUrl`, without a callback.
	 */
	function stopDownloadUrl(): void {
		abortDownloadUrlConversion();

		if (issuedDownloadUrl === "") return;

		revokeDownloadUrl();
		downloadUrl = undefined;
	}

	/**
	 * Starts a download URL conversion when the download SVG or the file format changed; aborts the previous one.
	 * A failed generation also withdraws the issued URL.
	 * @param currentResult - Latest build result.
	 * @param fileFormat - Current `downloadUrlFileFormat`.
	 */
	function syncDownloadUrl(currentResult: BuildResult, fileFormat: DownloadFileFormat): void {
		if (!currentResult.isSuccess) {
			abortDownloadUrlConversion();
			withdrawDownloadUrl(currentResult.errorMessage);

			return;
		}

		const DOWNLOAD_SVG = currentResult.downloadSvg;
		const REQUEST_KEY = DOWNLOAD_SVG == null ? "" : `${fileFormat}\n${DOWNLOAD_SVG}`;

		if (REQUEST_KEY === downloadRequestKey) return;

		abortDownloadUrlConversion();
		downloadRequestKey = REQUEST_KEY;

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

	$effect(() => {
		const TARGET_PATH = !logoInBase64 && logoPath ? logoPath : "";
		const IS_ALREADY_FETCHED = untrack(() => fetchedLogo.path === TARGET_PATH);

		if (TARGET_PATH === "" || IS_ALREADY_FETCHED) return undefined;

		const CONTROLLER = new AbortController();

		failedLogoPath = "";
		void loadLogo(TARGET_PATH, CONTROLLER);

		return () => {
			CONTROLLER.abort();
		};
	});

	$effect(() => {
		if (!IS_VISIBLE) return;

		const CURRENT_RESULT = RESULT;
		const IS_LOGO_RENDERED = IS_FETCHED_LOGO_RENDERED;

		untrack(() => {
			handleResult(CURRENT_RESULT, IS_LOGO_RENDERED);
		});
	});

	$effect(() => {
		if (!shouldGenerateDownloadUrl) {
			untrack(stopDownloadUrl);

			return;
		}

		if (!IS_VISIBLE) return;

		const CURRENT_RESULT = RESULT;
		const FILE_FORMAT = downloadUrlFileFormat;

		untrack(() => {
			syncDownloadUrl(CURRENT_RESULT, FILE_FORMAT);
		});
	});

	$effect(() => {
		return () => {
			downloadController?.abort();
			revokeDownloadUrl();
		};
	});
</script>

{#if !IS_VISIBLE}
	{@render loading?.()}
{:else if RESULT.isSuccess}
	<svg {...restAttributes} {...RESULT.attributes}>
		<!-- eslint-disable-next-line svelte/no-at-html-tags -- escaped by render/escape.ts -->
		{@html RESULT.content}
	</svg>
{:else}
	{@render failed?.(RESULT.errorMessage)}
{/if}
