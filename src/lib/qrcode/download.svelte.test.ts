import type { DownloadFileFormat } from "./download.js";
import type { ImageLoadingStub } from "#test-helpers/browser-stubs.js";

import { afterEach, describe, expect, it, vi } from "vitest";

import {
	IMAGE_INTRINSIC_SIZE,
	readBlobText,
	stubCanvas,
	stubImageLoading,
	stubObjectUrls,
} from "#test-helpers/browser-stubs.js";

import { createDownloadUrl, DOWNLOAD_FILE_FORMATS } from "./download.js";

// ─── Fixtures ───────────────────────────────────────────────────────────────────

const SVG =
	'<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200" viewBox="0 0 300 200"><rect width="300" height="200" fill="#000000"/></svg>';

const RASTER_CASES: readonly { fileFormat: DownloadFileFormat; mimeType: string }[] = [
	{ fileFormat: "png", mimeType: "image/png" },
	{ fileFormat: "jpg", mimeType: "image/jpeg" },
	{ fileFormat: "jpeg", mimeType: "image/jpeg" },
	{ fileFormat: "webp", mimeType: "image/webp" },
];

// ─── Helpers ────────────────────────────────────────────────────────────────────

let imageStub: ImageLoadingStub | undefined;

function useImages(mode: Parameters<typeof stubImageLoading>[0]): ImageLoadingStub {
	imageStub = stubImageLoading(mode);

	return imageStub;
}

afterEach(() => {
	imageStub?.restore();
	imageStub = undefined;
});

// ─── Tests ──────────────────────────────────────────────────────────────────────

describe("DOWNLOAD_FILE_FORMATS", () => {
	it("lists svg, png, jpg, jpeg and webp", () => {
		expect(DOWNLOAD_FILE_FORMATS).toEqual(["svg", "png", "jpg", "jpeg", "webp"]);
	});
});

describe("createDownloadUrl svg", () => {
	it("returns the object URL of an image/svg+xml blob holding the SVG markup", async () => {
		const URLS = stubObjectUrls();

		const URL_STRING = await createDownloadUrl({ fileFormat: "svg", height: 200, svg: SVG, width: 300 });

		expect(URLS.created).toHaveLength(1);
		expect(URL_STRING).toBe(URLS.created[0]?.url);
		expect(URLS.created[0]?.blob.type).toBe("image/svg+xml");
		expect(await readBlobText(URLS.created[0]?.blob)).toBe(SVG);
		expect(URLS.revoked).toEqual([]);
	});

	it("rejects with a readable Error when URL.createObjectURL is missing", async () => {
		// Node's own URL.createObjectURL shows through jsdom, so this test removes it (unstubGlobals restores URL)
		class UrlWithoutObjectUrls extends URL {}

		Object.defineProperty(UrlWithoutObjectUrls, "createObjectURL", { value: undefined });
		vi.stubGlobal("URL", UrlWithoutObjectUrls);

		await expect(createDownloadUrl({ fileFormat: "svg", height: 200, svg: SVG, width: 300 })).rejects.toThrow(
			/createObjectURL/,
		);
	});
});

describe("createDownloadUrl raster", () => {
	it.each(RASTER_CASES)("$fileFormat: toBlob is asked for $mimeType", async ({ fileFormat, mimeType }) => {
		const URLS = stubObjectUrls();
		const CANVAS = stubCanvas();

		useImages("load");

		const URL_STRING = await createDownloadUrl({ fileFormat, height: 200, svg: SVG, width: 300 });

		expect(CANVAS.requestedMimeTypes).toEqual([mimeType]);
		expect(URLS.created.find((entry) => entry.url === URL_STRING)?.blob.type).toBe(mimeType);
	});

	it("sizes the canvas from width/height, never from the image's intrinsic size, and draws at that size", async () => {
		stubObjectUrls();

		const CANVAS = stubCanvas();

		useImages("load");

		await createDownloadUrl({ fileFormat: "png", height: 200, svg: SVG, width: 300 });

		expect(IMAGE_INTRINSIC_SIZE).not.toEqual({ height: 200, width: 300 });
		expect(CANVAS.canvasSizesAtDraw).toEqual([{ height: 200, width: 300 }]);
		expect(CANVAS.drawImage.mock.calls[0]?.slice(-2)).toEqual([300, 200]);
	});

	it("rounds fractional sizes and keeps each side at least 1 pixel", async () => {
		stubObjectUrls();

		const CANVAS = stubCanvas();

		useImages("load");

		await createDownloadUrl({ fileFormat: "png", height: 0.3, svg: SVG, width: 199.6 });

		expect(CANVAS.canvasSizesAtDraw).toEqual([{ height: 1, width: 200 }]);
	});

	it("loads the SVG through a temporary object URL and revokes it, keeping the returned URL alive", async () => {
		const URLS = stubObjectUrls();
		const IMAGES = useImages("load");

		stubCanvas();

		const URL_STRING = await createDownloadUrl({ fileFormat: "png", height: 200, svg: SVG, width: 300 });
		const TEMPORARY = URLS.created.find((entry) => entry.blob.type === "image/svg+xml");

		expect(TEMPORARY).toBeDefined();
		expect(IMAGES.sources).toContain(TEMPORARY?.url);
		expect(URLS.revoked).toContain(TEMPORARY?.url);
		expect(URLS.getLiveUrls()).toEqual([URL_STRING]);
	});

	it("rejects when the canvas has no 2D context", async () => {
		const URLS = stubObjectUrls();
		const CANVAS = stubCanvas({ hasNullContext: true });

		useImages("load");

		await expect(createDownloadUrl({ fileFormat: "png", height: 200, svg: SVG, width: 300 })).rejects.toThrow(Error);
		expect(CANVAS.requestedMimeTypes).toEqual([]);
		expect(URLS.getLiveUrls()).toEqual([]);
	});

	it("rejects when toBlob produces no blob", async () => {
		const URLS = stubObjectUrls();

		stubCanvas({ hasNullBlob: true });
		useImages("load");

		await expect(createDownloadUrl({ fileFormat: "png", height: 200, svg: SVG, width: 300 })).rejects.toThrow(Error);
		expect(URLS.getLiveUrls()).toEqual([]);
	});

	it("rejects when the browser encodes another type than requested (Safari WebP to PNG)", async () => {
		const URLS = stubObjectUrls();

		stubCanvas({ blobType: "image/png" });
		useImages("load");

		await expect(createDownloadUrl({ fileFormat: "webp", height: 200, svg: SVG, width: 300 })).rejects.toThrow(/webp/i);
		expect(URLS.getLiveUrls()).toEqual([]);
	});

	it("rejects when the SVG image fails to load", async () => {
		const URLS = stubObjectUrls();
		const CANVAS = stubCanvas();

		useImages("error");

		await expect(createDownloadUrl({ fileFormat: "png", height: 200, svg: SVG, width: 300 })).rejects.toThrow(Error);
		expect(CANVAS.requestedMimeTypes).toEqual([]);
		expect(URLS.getLiveUrls()).toEqual([]);
	});

	it("rejects when there is no document", async () => {
		stubObjectUrls();
		stubCanvas();
		useImages("load");
		vi.stubGlobal("document", undefined);

		await expect(createDownloadUrl({ fileFormat: "png", height: 200, svg: SVG, width: 300 })).rejects.toThrow(
			/document/i,
		);
	});
});

describe("createDownloadUrl invalid options", () => {
	it("rejects an unknown file format", async () => {
		const URLS = stubObjectUrls();

		await expect(
			// @ts-expect-error - testing an unsupported format from an untyped consumer
			createDownloadUrl({ fileFormat: "gif", height: 200, svg: SVG, width: 300 }),
		).rejects.toThrow(/gif/);
		expect(URLS.created).toEqual([]);
	});

	it.each([
		{ height: 200, label: "NaN width", width: Number.NaN },
		{ height: Number.POSITIVE_INFINITY, label: "infinite height", width: 300 },
		{ height: 0, label: "zero height", width: 300 },
		{ height: 200, label: "negative width", width: -1 },
	])("rejects $label", async ({ height, width }) => {
		const URLS = stubObjectUrls();

		stubCanvas();
		useImages("load");

		await expect(createDownloadUrl({ fileFormat: "png", height, svg: SVG, width })).rejects.toThrow(Error);
		expect(URLS.created).toEqual([]);
	});
});

describe("createDownloadUrl abort", () => {
	it("rejects with an AbortError when the signal is already aborted", async () => {
		const URLS = stubObjectUrls();
		const CONTROLLER = new AbortController();

		stubCanvas();
		useImages("load");
		CONTROLLER.abort();

		await expect(
			createDownloadUrl({ fileFormat: "png", height: 200, signal: CONTROLLER.signal, svg: SVG, width: 300 }),
		).rejects.toMatchObject({ name: "AbortError" });
		expect(URLS.getLiveUrls()).toEqual([]);
	});

	it("rejects with an AbortError when aborted during the conversion and leaves no live URL", async () => {
		const URLS = stubObjectUrls();
		const CONTROLLER = new AbortController();
		const IMAGES = useImages("manual");
		const CANVAS = stubCanvas();

		const PROMISE = createDownloadUrl({
			fileFormat: "png",
			height: 200,
			signal: CONTROLLER.signal,
			svg: SVG,
			width: 300,
		});

		await vi.waitFor(() => expect(IMAGES.pending).toHaveLength(1));
		CONTROLLER.abort();
		IMAGES.settleAll("load");

		await expect(PROMISE).rejects.toMatchObject({ name: "AbortError" });
		expect(CANVAS.requestedMimeTypes).toEqual([]);
		expect(URLS.getLiveUrls()).toEqual([]);
	});

	it("rejects with an AbortError for an aborted svg conversion", async () => {
		const URLS = stubObjectUrls();
		const CONTROLLER = new AbortController();

		CONTROLLER.abort();

		await expect(
			createDownloadUrl({ fileFormat: "svg", height: 200, signal: CONTROLLER.signal, svg: SVG, width: 300 }),
		).rejects.toMatchObject({ name: "AbortError" });
		expect(URLS.getLiveUrls()).toEqual([]);
	});
});
