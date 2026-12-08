/** Largest logo accepted, in bytes (2 MB): bounds the memory a `logoPath` response and its data URL can take. */
const MAX_LOGO_SIZE_IN_BYTES = 2 * 1024 * 1024;

/**
 * Builds the error of a logo above the size limit.
 * @param path - Logo URL or path.
 * @param sizeInBytes - Size of the logo.
 * @returns Readable error.
 */
function createLogoTooLargeError(path: string, sizeInBytes: number): Error {
	return new Error(
		`The logo "${path}" is ${sizeInBytes} bytes, more than the maximum of ${MAX_LOGO_SIZE_IN_BYTES} bytes (2 MB)`,
	);
}

/**
 * Reads a blob as a data URL.
 * @param blob - Blob to read.
 * @returns The `data:` URL.
 */
function readBlobAsDataUrl(blob: Blob): Promise<string> {
	return new Promise((resolve, reject) => {
		const READER = new FileReader();

		function handleLoad(): void {
			if (typeof READER.result === "string") {
				resolve(READER.result);

				return;
			}

			reject(new Error("Reading the logo did not produce a data URL"));
		}

		function handleError(): void {
			reject(new Error("Failed to read the logo as a data URL"));
		}

		READER.addEventListener("load", handleLoad, { once: true });
		READER.addEventListener("error", handleError, { once: true });
		READER.readAsDataURL(blob);
	});
}

/**
 * Fetches an image and returns it as a `data:image/…` URL, ready for the logo layer.
 * @param path - URL or path of the image.
 * @param signal - Aborts the request.
 * @returns The image as a data URL.
 * @throws {Error} When `fetch`/`FileReader` are unavailable, the response is not OK, the logo is larger than 2 MB
 * (by its `Content-Length` header when present, and always by its body size), the response is not an image, the
 * blob cannot be read, or the request is aborted.
 */
async function fetchLogoDataUrl(path: string, signal: AbortSignal): Promise<string> {
	if (typeof fetch !== "function" || typeof FileReader === "undefined") {
		throw new Error(
			"Loading a logo from logoPath requires fetch and FileReader, which are unavailable in this environment",
		);
	}

	const RESPONSE = await fetch(path, { signal });

	if (!RESPONSE.ok) throw new Error(`Failed to fetch the logo "${path}": HTTP ${RESPONSE.status}`);

	const DECLARED_SIZE_IN_BYTES = Number(RESPONSE.headers.get("Content-Length") ?? Number.NaN);

	if (Number.isFinite(DECLARED_SIZE_IN_BYTES) && DECLARED_SIZE_IN_BYTES > MAX_LOGO_SIZE_IN_BYTES) {
		throw createLogoTooLargeError(path, DECLARED_SIZE_IN_BYTES);
	}

	const BLOB = await RESPONSE.blob();

	if (BLOB.size > MAX_LOGO_SIZE_IN_BYTES) throw createLogoTooLargeError(path, BLOB.size);

	if (!BLOB.type.startsWith("image/")) {
		throw new Error(`The logo "${path}" is not an image (content type "${BLOB.type}")`);
	}

	return await readBlobAsDataUrl(BLOB);
}

export { fetchLogoDataUrl };
