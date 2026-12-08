import { describe, expect, it } from "vitest";

import { createDeferred, createLogoResponse, stubFetch } from "$test-helpers/browser-stubs.js";

import { fetchLogoDataUrl } from "./fetch-logo.js";

// ─── Fixtures ───────────────────────────────────────────────────────────────────

const LOGO_PATH = "/logo.png";
const MAX_LOGO_SIZE_IN_BYTES = 2_097_152;

// ─── Helpers ────────────────────────────────────────────────────────────────────

function fetchWithSignal(): Promise<string> {
	return fetchLogoDataUrl(LOGO_PATH, new AbortController().signal);
}

// ─── Tests ──────────────────────────────────────────────────────────────────────

describe("fetchLogoDataUrl success", () => {
	it("resolves the image as a base64 data:image URL of its bytes", async () => {
		const FETCH = stubFetch(() => Promise.resolve(createLogoResponse({ body: ["PNGDATA"] })));

		const DATA_URL = await fetchWithSignal();

		expect(DATA_URL).toBe("data:image/png;base64,UE5HREFUQQ==");
		expect(FETCH.mock.calls[0]?.[0]).toBe(LOGO_PATH);
	});

	it("accepts a logo of exactly 2,097,152 bytes", async () => {
		stubFetch(() =>
			Promise.resolve(
				createLogoResponse({
					body: [new Uint8Array(MAX_LOGO_SIZE_IN_BYTES)],
					contentLength: String(MAX_LOGO_SIZE_IN_BYTES),
				}),
			),
		);

		await expect(fetchWithSignal()).resolves.toMatch(/^data:image\/png;base64,A{100}/);
	});

	it("accepts an SVG logo", async () => {
		stubFetch(() => Promise.resolve(createLogoResponse({ body: ["<svg/>"], contentType: "image/svg+xml" })));

		await expect(fetchWithSignal()).resolves.toBe("data:image/svg+xml;base64,PHN2Zy8+");
	});
});

describe("fetchLogoDataUrl failures", () => {
	it("rejects an HTTP error with a message naming the status", async () => {
		stubFetch(() => Promise.resolve(createLogoResponse({ status: 404 })));

		await expect(fetchWithSignal()).rejects.toThrow(/404/);
	});

	it("rejects a non-image content type", async () => {
		stubFetch(() => Promise.resolve(createLogoResponse({ body: ["<html></html>"], contentType: "text/html" })));

		await expect(fetchWithSignal()).rejects.toThrow(/text\/html|image/);
	});

	it("rejects a Content-Length above 2 MB even before reading the body", async () => {
		stubFetch(() =>
			Promise.resolve(createLogoResponse({ body: ["PNGDATA"], contentLength: String(MAX_LOGO_SIZE_IN_BYTES + 1) })),
		);

		await expect(fetchWithSignal()).rejects.toThrow(Error);
	});

	it("rejects a body above 2 MB when Content-Length is absent", async () => {
		stubFetch(() => Promise.resolve(createLogoResponse({ body: [new Uint8Array(MAX_LOGO_SIZE_IN_BYTES + 1)] })));

		await expect(fetchWithSignal()).rejects.toThrow(Error);
	});

	it("rejects a body above 2 MB even when Content-Length understates it", async () => {
		stubFetch(() =>
			Promise.resolve(createLogoResponse({ body: [new Uint8Array(MAX_LOGO_SIZE_IN_BYTES + 1)], contentLength: "10" })),
		);

		await expect(fetchWithSignal()).rejects.toThrow(Error);
	});

	it("rejects when reading the body fails", async () => {
		stubFetch(() => Promise.resolve(createLogoResponse({ blobError: new TypeError("body stream broke") })));

		await expect(fetchWithSignal()).rejects.toThrow(Error);
	});

	it("rejects when the network request fails", async () => {
		stubFetch(() => Promise.reject(new TypeError("Failed to fetch")));

		await expect(fetchWithSignal()).rejects.toThrow(Error);
	});
});

describe("fetchLogoDataUrl abort", () => {
	it("passes the signal to fetch and rejects with an AbortError when it aborts mid-request", async () => {
		const RESPONSE = createDeferred<ReturnType<typeof createLogoResponse>>();
		const FETCH = stubFetch(() => RESPONSE.promise);
		const CONTROLLER = new AbortController();

		const PROMISE = fetchLogoDataUrl(LOGO_PATH, CONTROLLER.signal);

		CONTROLLER.abort();
		RESPONSE.resolve(createLogoResponse());

		await expect(PROMISE).rejects.toMatchObject({ name: "AbortError" });
		expect((FETCH.mock.calls[0]?.[1] as RequestInit | undefined)?.signal).toBe(CONTROLLER.signal);
	});

	it("rejects with an AbortError when the signal aborts after the headers arrived, before the body is read", async () => {
		const CONTROLLER = new AbortController();

		stubFetch(() => {
			queueMicrotask(() => CONTROLLER.abort());

			return Promise.resolve(createLogoResponse());
		});

		await expect(fetchLogoDataUrl(LOGO_PATH, CONTROLLER.signal)).rejects.toMatchObject({ name: "AbortError" });
	});
});
