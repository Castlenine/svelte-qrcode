// ─── Types ──────────────────────────────────────────────────────────────────────

/** Every file format a download URL can be generated in. */
const DOWNLOAD_FILE_FORMATS = ["svg", "png", "jpg", "jpeg", "webp"] as const;

/** File format of the download URL. */
type DownloadFileFormat = (typeof DOWNLOAD_FILE_FORMATS)[number];

interface CreateDownloadUrlOptions {
	fileFormat: DownloadFileFormat;
	/** Height of the output image in pixels (rounded for raster formats). */
	height: number;
	/** Aborts the conversion; the promise then rejects with an `AbortError`. */
	signal?: AbortSignal;
	/** Fixed-size SVG markup (explicit `width`/`height` attributes) to convert. */
	svg: string;
	/** Width of the output image in pixels (rounded for raster formats). */
	width: number;
}

// ─── Constants ──────────────────────────────────────────────────────────────────

const MIME_TYPES: Readonly<Record<DownloadFileFormat, string>> = {
	jpeg: "image/jpeg",
	jpg: "image/jpeg",
	png: "image/png",
	svg: "image/svg+xml",
	webp: "image/webp",
};

// ─── Helpers ────────────────────────────────────────────────────────────────────

/**
 * Tells whether a value is a supported download file format.
 * @param value - Candidate.
 * @returns Whether `value` is a `DownloadFileFormat`.
 */
function isDownloadFileFormat(value: unknown): value is DownloadFileFormat {
	return DOWNLOAD_FILE_FORMATS.some((fileFormat) => fileFormat === value);
}

/**
 * Creates the error an aborted conversion rejects with.
 * @returns Error named `AbortError`.
 */
function createAbortError(): Error {
	const ERROR = new Error("Download URL generation was aborted");

	ERROR.name = "AbortError";

	return ERROR;
}

/**
 * Throws when the signal is aborted.
 * @param signal - Optional abort signal.
 * @throws {Error} `AbortError` when `signal` is aborted.
 */
function throwIfAborted(signal: AbortSignal | undefined): void {
	if (signal?.aborted === true) throw createAbortError();
}

/**
 * Loads an image URL into an `HTMLImageElement`.
 * @param url - Image URL.
 * @param signal - Optional abort signal.
 * @returns The loaded image.
 */
function loadImage(url: string, signal: AbortSignal | undefined): Promise<HTMLImageElement> {
	return new Promise((resolve, reject) => {
		const IMAGE = new Image();

		function removeListeners(): void {
			IMAGE.removeEventListener("load", handleLoad);
			IMAGE.removeEventListener("error", handleError);
			signal?.removeEventListener("abort", handleAbort);
		}

		function handleLoad(): void {
			removeListeners();
			resolve(IMAGE);
		}

		function handleError(): void {
			removeListeners();
			reject(new Error("Failed to load the QR code SVG as an image for rasterization"));
		}

		function handleAbort(): void {
			removeListeners();
			reject(createAbortError());
		}

		IMAGE.addEventListener("load", handleLoad);
		IMAGE.addEventListener("error", handleError);
		signal?.addEventListener("abort", handleAbort);
		IMAGE.src = url;
	});
}

/**
 * Encodes a canvas as an image blob.
 * @param canvas - Canvas to encode.
 * @param mimeType - Target MIME type.
 * @returns The encoded blob, always of `mimeType`.
 * @throws {Error} When the canvas produces no blob, or falls back to another format (Safari encodes `image/webp`
 * requests as PNG).
 */
function canvasToBlob(canvas: HTMLCanvasElement, mimeType: string): Promise<Blob> {
	return new Promise((resolve, reject) => {
		canvas.toBlob((blob) => {
			if (blob == null) {
				reject(new Error(`The canvas could not encode the QR code as ${mimeType}`));

				return;
			}

			if (blob.type !== mimeType) {
				reject(
					new Error(
						`This browser cannot encode ${mimeType} images (it produced ${blob.type || "an unknown type"}); choose another downloadUrlFileFormat`,
					),
				);

				return;
			}

			resolve(blob);
		}, mimeType);
	});
}

/**
 * Rasterizes a fixed-size SVG blob through a canvas sized from `width`/`height` (never from the image's intrinsic
 * size, which is 0×0 for a `viewBox`-only SVG).
 * @param options - Conversion options.
 * @param options.height - Output height in pixels.
 * @param options.mimeType - Output MIME type.
 * @param options.signal - Optional abort signal.
 * @param options.svgBlob - SVG to rasterize.
 * @param options.width - Output width in pixels.
 * @returns The raster image blob.
 */
async function rasterizeSvg(options: {
	height: number;
	mimeType: string;
	signal: AbortSignal | undefined;
	svgBlob: Blob;
	width: number;
}): Promise<Blob> {
	const { height, mimeType, signal, svgBlob, width } = options;

	if (typeof document === "undefined" || typeof Image === "undefined") {
		throw new Error(`Converting the QR code to ${mimeType} requires a browser (document and Image are unavailable)`);
	}

	const SVG_URL = URL.createObjectURL(svgBlob);

	try {
		const IMAGE = await loadImage(SVG_URL, signal);
		const CANVAS = document.createElement("canvas");
		const CANVAS_WIDTH = Math.max(1, Math.round(width));
		const CANVAS_HEIGHT = Math.max(1, Math.round(height));

		CANVAS.width = CANVAS_WIDTH;
		CANVAS.height = CANVAS_HEIGHT;

		const CONTEXT = CANVAS.getContext("2d");

		if (CONTEXT == null) throw new Error("The canvas 2D context is unavailable, so the QR code cannot be rasterized");

		CONTEXT.drawImage(IMAGE, 0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

		return await canvasToBlob(CANVAS, mimeType);
	} finally {
		URL.revokeObjectURL(SVG_URL);
	}
}

// ─── Entry point ────────────────────────────────────────────────────────────────

/**
 * Creates an object URL (`blob:`) for the QR code in the requested file format. The caller owns the URL and must
 * release it with `URL.revokeObjectURL` once it is no longer used.
 * @param options - SVG, file format, output size and optional abort signal.
 * @returns The object URL.
 * @throws {Error} When the file format is unknown, the size is not a finite number above 0, object URLs are
 * unavailable, a raster format is requested outside a browser, the canvas has no 2D context or cannot encode
 * the format (including a browser silently encoding another format instead), the SVG fails to load as an image,
 * or the signal aborts (`AbortError`).
 */
async function createDownloadUrl(options: CreateDownloadUrlOptions): Promise<string> {
	const { fileFormat, height, signal, svg, width } = options;
	const IS_SIZE_VALID = Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0;

	if (!isDownloadFileFormat(fileFormat)) {
		throw new Error(
			`Unknown download file format "${String(fileFormat)}": expected one of ${DOWNLOAD_FILE_FORMATS.join(", ")}`,
		);
	}

	if (!IS_SIZE_VALID) {
		throw new Error(
			`Download width and height must be finite numbers above 0, received ${String(width)} and ${String(height)}`,
		);
	}

	if (typeof URL === "undefined" || typeof URL.createObjectURL !== "function") {
		throw new Error("Creating a download URL requires URL.createObjectURL, which is unavailable in this environment");
	}

	throwIfAborted(signal);

	const SVG_BLOB = new Blob([svg], { type: MIME_TYPES.svg });

	if (fileFormat === "svg") return URL.createObjectURL(SVG_BLOB);

	const RASTER_BLOB = await rasterizeSvg({
		height,
		mimeType: MIME_TYPES[fileFormat],
		signal,
		svgBlob: SVG_BLOB,
		width,
	});

	throwIfAborted(signal);

	return URL.createObjectURL(RASTER_BLOB);
}

export type { CreateDownloadUrlOptions, DownloadFileFormat };

export { createDownloadUrl, DOWNLOAD_FILE_FORMATS };
