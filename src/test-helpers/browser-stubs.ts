// Stubs for the browser APIs jsdom lacks (object URLs, canvas, image loading, `fetch` with a jsdom `Blob`).
// For jsdom suites (`*.svelte.test.ts`) only. `vi.stubGlobal` stubs are undone by `unstubGlobals` and `vi.spyOn`
// spies by `restoreMocks`; the image stub patches `HTMLImageElement.prototype` and must be undone with `restore()`.

import type { Mock } from "vitest";

import { vi } from "vitest";

// ─── Types ──────────────────────────────────────────────────────────────────────

interface CreatedObjectUrl {
	blob: Blob;
	url: string;
}

interface ObjectUrlRecorder {
	readonly created: CreatedObjectUrl[];
	/** URLs created and not revoked yet. */
	getLiveUrls: () => string[];
	readonly revoked: string[];
}

interface CanvasRecorder {
	/** Canvas `width`/`height` when the image was drawn, one entry per `drawImage` call. */
	readonly canvasSizesAtDraw: { height: number; width: number }[];
	readonly drawImage: Mock;
	/** MIME type requested from each `toBlob` call. */
	readonly requestedMimeTypes: (string | undefined)[];
}

interface CanvasStubOptions {
	/** Type of the blob `toBlob` produces; defaults to the requested MIME type. */
	blobType?: string;
	/** `getContext("2d")` returns `null`. */
	hasNullContext?: boolean;
	/** `toBlob` calls back with `null`. */
	hasNullBlob?: boolean;
}

type ImageOutcome = "error" | "load";

interface ImageLoadingStub {
	/** Images whose `src` was set and that have not settled yet (only with `"manual"`). */
	readonly pending: HTMLImageElement[];
	/** Undoes the prototype patch. */
	restore: () => void;
	/** Settles every pending image. */
	settleAll: (outcome: ImageOutcome) => void;
	/** Every `src` set on an image. */
	readonly sources: string[];
}

interface LogoResponseOptions {
	/** Rejects `blob()` with this error. */
	blobError?: Error;
	body?: BlobPart[];
	/** `Content-Length` header; omitted when `undefined`. */
	contentLength?: string;
	contentType?: string;
	status?: number;
}

interface FakeResponse {
	blob: () => Promise<Blob>;
	headers: { get: (name: string) => string | null };
	ok: boolean;
	status: number;
	statusText: string;
}

interface Deferred<T> {
	promise: Promise<T>;
	reject: (reason: unknown) => void;
	resolve: (value: T) => void;
}

interface FetchStubOptions {
	/** Resolves even after the signal aborted, like a response that was already on its way. */
	shouldIgnoreAbort?: boolean;
}

// ─── Constants ──────────────────────────────────────────────────────────────────

/** Intrinsic size reported by every stubbed image; must never leak into a canvas size. */
const IMAGE_INTRINSIC_SIZE = { height: 480, width: 640 } as const;

// ─── Object URLs ────────────────────────────────────────────────────────────────

/**
 * Stubs `URL.createObjectURL` / `URL.revokeObjectURL` and records their calls.
 * @param onCreate - Called synchronously with each created URL, before `createObjectURL` returns.
 */
function stubObjectUrls(onCreate?: (entry: CreatedObjectUrl) => void): ObjectUrlRecorder {
	const CREATED: CreatedObjectUrl[] = [];
	const REVOKED: string[] = [];

	class StubUrl extends URL {
		static createObjectURL(blob: Blob): string {
			const ENTRY = { blob, url: `blob:stub/${CREATED.length + 1}` };

			CREATED.push(ENTRY);
			onCreate?.(ENTRY);

			return ENTRY.url;
		}

		static revokeObjectURL(url: string): void {
			REVOKED.push(url);
		}
	}

	vi.stubGlobal("URL", StubUrl);

	return {
		created: CREATED,
		getLiveUrls: () => CREATED.map((entry) => entry.url).filter((url) => !REVOKED.includes(url)),
		revoked: REVOKED,
	};
}

function readBlobText(blob: Blob): Promise<string> {
	return new Promise((resolve, reject) => {
		const READER = new FileReader();

		READER.addEventListener("load", () => {
			if (typeof READER.result === "string") resolve(READER.result);
			else reject(new Error("readBlobText did not read text"));
		});

		READER.addEventListener("error", () => reject(new Error("readBlobText failed")));
		READER.readAsText(blob);
	});
}

// ─── Canvas ─────────────────────────────────────────────────────────────────────

function stubCanvas(options: CanvasStubOptions = {}): CanvasRecorder {
	const CANVAS_SIZES_AT_DRAW: { height: number; width: number }[] = [];
	const REQUESTED_MIME_TYPES: (string | undefined)[] = [];
	// Shared by every 2D context the stub creates
	const DRAW_IMAGE: Mock = vi.fn();

	function createContext(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
		const CONTEXT = {
			canvas,
			clearRect: vi.fn(),
			drawImage: (...parameters: unknown[]) => {
				CANVAS_SIZES_AT_DRAW.push({ height: canvas.height, width: canvas.width });
				DRAW_IMAGE(...parameters);
			},
			fillRect: vi.fn(),
			fillStyle: "",
			imageSmoothingEnabled: true,
			imageSmoothingQuality: "low",
		};

		return CONTEXT as unknown as CanvasRenderingContext2D;
	}

	vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(function getContext(this: HTMLCanvasElement) {
		return options.hasNullContext === true ? null : createContext(this);
	});

	vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((callback: BlobCallback, mimeType?: string) => {
		REQUESTED_MIME_TYPES.push(mimeType);
		queueMicrotask(() => {
			callback(
				options.hasNullBlob === true
					? null
					: new Blob(["raster"], { type: options.blobType ?? mimeType ?? "image/png" }),
			);
		});
	});

	return {
		canvasSizesAtDraw: CANVAS_SIZES_AT_DRAW,
		drawImage: DRAW_IMAGE,
		requestedMimeTypes: REQUESTED_MIME_TYPES,
	};
}

// ─── Image loading ──────────────────────────────────────────────────────────────

/**
 * Makes images settle when their `src` is set: `"load"` / `"error"` settle on the next microtask, `"manual"` waits for
 * `settleAll`. Settling dispatches the `load` / `error` event and settles `decode()`.
 */
function stubImageLoading(mode: ImageOutcome | "manual"): ImageLoadingStub {
	const PROTOTYPE = HTMLImageElement.prototype;
	const ORIGINAL_DESCRIPTORS = {
		decode: Object.getOwnPropertyDescriptor(PROTOTYPE, "decode"),
		naturalHeight: Object.getOwnPropertyDescriptor(PROTOTYPE, "naturalHeight"),
		naturalWidth: Object.getOwnPropertyDescriptor(PROTOTYPE, "naturalWidth"),
		src: Object.getOwnPropertyDescriptor(PROTOTYPE, "src"),
	};

	const PENDING: HTMLImageElement[] = [];
	const SOURCES: string[] = [];
	const DECODE_DEFERREDS = new WeakMap<HTMLImageElement, Deferred<void>>();
	const SOURCE_BY_IMAGE = new WeakMap<HTMLImageElement, string>();

	function getDecodeDeferred(image: HTMLImageElement): Deferred<void> {
		const EXISTING = DECODE_DEFERREDS.get(image);

		if (EXISTING != null) return EXISTING;

		const DEFERRED = createDeferred<void>();

		// `decode()` may never be called; keep its rejection from surfacing as unhandled
		DEFERRED.promise.catch(() => undefined);
		DECODE_DEFERREDS.set(image, DEFERRED);

		return DEFERRED;
	}

	function settle(image: HTMLImageElement, outcome: ImageOutcome): void {
		const DEFERRED = getDecodeDeferred(image);

		if (outcome === "load") DEFERRED.resolve();
		else DEFERRED.reject(new Error("stub image error"));
		image.dispatchEvent(new Event(outcome));
	}

	Object.defineProperty(PROTOTYPE, "src", {
		configurable: true,
		get(this: HTMLImageElement) {
			return SOURCE_BY_IMAGE.get(this) ?? "";
		},
		set(this: HTMLImageElement, value: string) {
			SOURCE_BY_IMAGE.set(this, String(value));
			SOURCES.push(String(value));
			getDecodeDeferred(this);

			if (mode === "manual") {
				PENDING.push(this);

				return;
			}

			queueMicrotask(() => settle(this, mode));
		},
	});

	Object.defineProperty(PROTOTYPE, "decode", {
		configurable: true,
		value(this: HTMLImageElement) {
			return getDecodeDeferred(this).promise;
		},
	});

	Object.defineProperty(PROTOTYPE, "naturalWidth", {
		configurable: true,
		get: () => IMAGE_INTRINSIC_SIZE.width,
	});

	Object.defineProperty(PROTOTYPE, "naturalHeight", {
		configurable: true,
		get: () => IMAGE_INTRINSIC_SIZE.height,
	});

	return {
		pending: PENDING,
		restore: () => {
			Object.entries(ORIGINAL_DESCRIPTORS).forEach(([key, descriptor]) => {
				if (descriptor == null) {
					Reflect.deleteProperty(PROTOTYPE, key);

					return;
				}

				Object.defineProperty(PROTOTYPE, key, descriptor);
			});
		},
		settleAll: (outcome: ImageOutcome) => {
			PENDING.splice(0).forEach((image) => settle(image, outcome));
		},
		sources: SOURCES,
	};
}

// ─── Fetch ──────────────────────────────────────────────────────────────────────

function createDeferred<T>(): Deferred<T> {
	let resolvePromise: (value: T) => void = () => undefined;
	let rejectPromise: (reason: unknown) => void = () => undefined;
	const PROMISE = new Promise<T>((resolve, reject) => {
		resolvePromise = resolve;
		rejectPromise = reject;
	});

	return { promise: PROMISE, reject: rejectPromise, resolve: resolvePromise };
}

function createAbortError(): DOMException {
	return new DOMException("The operation was aborted.", "AbortError");
}

/** A `fetch` response whose `blob()` returns a jsdom `Blob` (Node's `Blob` is not readable by jsdom's `FileReader`). */
function createLogoResponse(options: LogoResponseOptions = {}): FakeResponse {
	const STATUS = options.status ?? 200;
	const CONTENT_TYPE = options.contentType ?? "image/png";
	const HEADERS: Record<string, string> = { "content-type": CONTENT_TYPE };

	if (options.contentLength != null) HEADERS["content-length"] = options.contentLength;

	return {
		blob: () =>
			options.blobError == null
				? Promise.resolve(new Blob(options.body ?? ["PNGDATA"], { type: CONTENT_TYPE }))
				: Promise.reject(options.blobError),
		headers: { get: (name: string) => HEADERS[name.toLowerCase()] ?? null },
		ok: STATUS >= 200 && STATUS < 300,
		status: STATUS,
		statusText: STATUS === 404 ? "Not Found" : "",
	};
}

/**
 * Stubs `fetch` with `handler`; like the real `fetch`, the returned promise rejects with an `AbortError` once the
 * request's signal aborts (unless `shouldIgnoreAbort`).
 */
function stubFetch(handler: (path: string) => Promise<FakeResponse>, options: FetchStubOptions = {}): Mock {
	const FETCH = vi.fn((input: unknown, init?: RequestInit) => {
		const SIGNAL = init?.signal ?? undefined;

		return new Promise<FakeResponse>((resolve, reject) => {
			if (options.shouldIgnoreAbort === true) {
				handler(String(input)).then(resolve, reject);

				return;
			}

			if (SIGNAL?.aborted === true) {
				reject(createAbortError());

				return;
			}

			SIGNAL?.addEventListener("abort", () => reject(createAbortError()));
			// Like the real body stream, reading the body rejects once the request's signal aborted
			handler(String(input)).then(
				(response) =>
					resolve({
						...response,
						blob: () => (SIGNAL?.aborted === true ? Promise.reject(createAbortError()) : response.blob()),
					}),
				reject,
			);
		});
	});

	vi.stubGlobal("fetch", FETCH);

	return FETCH;
}

export type { CanvasRecorder, CreatedObjectUrl, Deferred, FakeResponse, ImageLoadingStub, ObjectUrlRecorder };

export {
	createAbortError,
	createDeferred,
	createLogoResponse,
	IMAGE_INTRINSIC_SIZE,
	readBlobText,
	stubCanvas,
	stubFetch,
	stubImageLoading,
	stubObjectUrls,
};
