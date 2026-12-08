import type { ComponentProps } from "svelte";
import type { FakeResponse, ImageLoadingStub } from "$test-helpers/browser-stubs.js";
import type { Gradient } from "./types.js";
import type { Mock } from "vitest";

import { tick } from "svelte";

import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/svelte";

import PackageDefault from "$lib/index.js";

import QRCodeConsumer from "$test-helpers/QRCodeConsumer.svelte";
import {
	createDeferred,
	createLogoResponse,
	readBlobText,
	stubCanvas,
	stubFetch,
	stubImageLoading,
	stubObjectUrls,
} from "$test-helpers/browser-stubs.js";

import QRCode from "./QRCode.svelte";

// ─── Types ──────────────────────────────────────────────────────────────────────

type QrCodePropsInput = Partial<ComponentProps<QRCode>>;

type EventName =
	| "downloadUrlGenerated"
	| "downloadUrlGenerationFailed"
	| "qrCodeGenerated"
	| "qrCodeGenerationFailed"
	| "qrCodeRegeneratedWithLogo";

/** One spy per event; each receives the event `detail`. */
type EventSpies = Record<EventName, Mock>;

// ─── Fixtures ───────────────────────────────────────────────────────────────────

const DATA = "HELLO";
const LOGO_PATH = "/logo.png";
const LOGO_BASE64 = "data:image/png;base64,TE9HTw==";
// base64 of the default stub logo body "PNGDATA"
const FETCHED_LOGO_DATA_URL = "data:image/png;base64,UE5HREFUQQ==";
// base64 of "BBB"
const FETCHED_LOGO_B_DATA_URL = "data:image/png;base64,QkJC";

const EVENT_NAMES: readonly EventName[] = [
	"downloadUrlGenerated",
	"downloadUrlGenerationFailed",
	"qrCodeGenerated",
	"qrCodeGenerationFailed",
	"qrCodeRegeneratedWithLogo",
];

const LINEAR_GRADIENT: Gradient = {
	colorStops: [
		{ color: "#000000", offsetInPercent: 0 },
		{ color: "#ff0000", offsetInPercent: 100 },
	],
	type: "linear",
};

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

function createEventSpies(): EventSpies {
	return {
		downloadUrlGenerated: vi.fn(),
		downloadUrlGenerationFailed: vi.fn(),
		qrCodeGenerated: vi.fn(),
		qrCodeGenerationFailed: vi.fn(),
		qrCodeRegeneratedWithLogo: vi.fn(),
	};
}

/** Mounts `QRCode` directly and subscribes with `component.$on` once `render` returns. */
function renderQrCode(props: QrCodePropsInput = {}) {
	const RESULT = render(QRCode, { props: { data: DATA, ...props } });
	const EVENTS = createEventSpies();

	EVENT_NAMES.forEach((name) => {
		RESULT.component.$on(name, (event: CustomEvent<unknown>) => {
			EVENTS[name](event.detail);
		});
	});

	return { ...RESULT, events: EVENTS, getSvg: () => RESULT.container.querySelector("svg") };
}

/** Mounts `QRCode` inside a parent that listens with `on:`, as consumer markup does. */
function renderAsConsumer(props: QrCodePropsInput = {}) {
	const EVENTS = createEventSpies();
	let currentProps: ComponentProps<QRCode> = { data: DATA, ...props };
	const RESULT = render(QRCodeConsumer, {
		props: {
			onEvent: (name: string, detail: unknown) => {
				EVENTS[name as EventName](detail);
			},
			qrCodeProps: currentProps,
		},
	});

	function setProps(changes: QrCodePropsInput): void {
		currentProps = { ...currentProps, ...changes };
		RESULT.component.$set({ qrCodeProps: currentProps });
	}

	return { ...RESULT, events: EVENTS, getSvg: () => RESULT.container.querySelector("svg"), setProps };
}

/** Lets pending microtasks, Svelte updates and zero-delay timers run. */
async function flush(): Promise<void> {
	await tick();
	await new Promise((resolve) => {
		setTimeout(resolve, 0);
	});

	await tick();
}

function detailsOf(spy: Mock): unknown[] {
	return spy.mock.calls.map(([detail]) => detail as unknown);
}

function fillOf(container: Element, selector: string): string | null {
	return container.querySelector(selector)?.getAttribute("fill") ?? null;
}

function signalOfCall(fetchSpy: Mock, index: number): AbortSignal | undefined {
	return (fetchSpy.mock.calls[index]?.[1] as RequestInit | undefined)?.signal ?? undefined;
}

function okLogo(body = "PNGDATA"): Promise<FakeResponse> {
	return Promise.resolve(createLogoResponse({ body: [body] }));
}

// ─── Tests ──────────────────────────────────────────────────────────────────────

describe("QRCode rendering", () => {
	it('renders an svg with role "img" labeled "QR code" by default, with the default size and colors', async () => {
		const { container, getSvg } = renderQrCode();

		await flush();

		const SVG = getSvg();

		expect(screen.getByRole("img", { name: "QR code" })).toBe(SVG);
		expect([SVG?.getAttribute("width"), SVG?.getAttribute("height")]).toEqual(["256", "256"]);
		expect(fillOf(container, ".svelte-qrcode-background")).toBe("#ffffff");
		expect(fillOf(container, ".svelte-qrcode-module")).toBe("#000000");
	});

	it("uses title as the accessible name and first <title> child", async () => {
		const { getSvg } = renderQrCode({ title: "Pay me" });

		await flush();

		expect(screen.getByRole("img", { name: "Pay me" })).toBe(getSvg());
		expect(getSvg()?.firstElementChild?.textContent).toBe("Pay me");
	});

	it("sets id on the svg", async () => {
		const { getSvg } = renderQrCode({ id: "my-code" });

		await flush();

		expect(getSvg()?.getAttribute("id")).toBe("my-code");
	});

	it("the package default export renders the same component", async () => {
		const { container } = render(PackageDefault, { props: { data: DATA } });

		await flush();

		expect(container.querySelector('svg[role="img"]')).not.toBeNull();
	});

	it("a color payload injects no element into the DOM", async () => {
		const { container } = renderQrCode({ color: '"/><img src=x onerror=alert(1)>' });

		await flush();

		expect(container.querySelector("img, script, [onerror]")).toBeNull();
	});
});

describe("QRCode first generation events", () => {
	it("a listener attached with $on right after render receives the first qrCodeGenerated", async () => {
		const { events } = renderQrCode();

		await flush();

		expect(detailsOf(events.qrCodeGenerated)).toEqual([
			{ errorCorrectionLevel: "M", mode: "alphanumeric", version: 1 },
		]);
	});

	it("a listener attached with $on right after render receives the first qrCodeGenerationFailed", async () => {
		const { events } = renderQrCode({ data: "" });

		await flush();

		expect(events.qrCodeGenerationFailed).toHaveBeenCalledTimes(1);
	});

	it("dispatches the first event exactly once to both an on: listener and a $on listener", async () => {
		const ON_LISTENER = vi.fn();
		const DOLLAR_ON_LISTENER = vi.fn();
		let child: QRCode | undefined;

		render(QRCodeConsumer, {
			props: {
				onEvent: (name: string, detail: unknown) => {
					if (name === "qrCodeGenerated") ON_LISTENER(detail);
				},
				onQrCodeMount: (qrCode: QRCode) => {
					child = qrCode;
				},
				qrCodeProps: { data: DATA },
			},
		});

		// Right after creation, before the first event
		child?.$on("qrCodeGenerated", (event: CustomEvent<unknown>) => {
			DOLLAR_ON_LISTENER(event.detail);
		});

		await flush();

		expect(child).toBeDefined();
		expect(ON_LISTENER).toHaveBeenCalledTimes(1);
		expect(DOLLAR_ON_LISTENER).toHaveBeenCalledTimes(1);
	});

	it("a component destroyed right after creation dispatches nothing, fetches no logo and converts nothing", async () => {
		const URLS = stubObjectUrls();
		const FETCH = stubFetch(() => okLogo());
		const { events, unmount } = renderQrCode({ logoPath: LOGO_PATH, shouldGenerateDownloadUrl: true });

		unmount();
		await flush();
		await flush();

		EVENT_NAMES.forEach((name) => expect(events[name]).not.toHaveBeenCalled());
		expect(FETCH).not.toHaveBeenCalled();
		expect(URLS.created).toEqual([]);
	});

	it("dispatches qrCodeGenerated once on the first render with the resolved encoding", async () => {
		const { events } = renderAsConsumer();

		await flush();

		expect(detailsOf(events.qrCodeGenerated)).toEqual([
			{ errorCorrectionLevel: "M", mode: "alphanumeric", version: 1 },
		]);
		expect(events.qrCodeGenerationFailed).not.toHaveBeenCalled();
	});

	it('resolves level "H" for logoInBase64', async () => {
		const { events } = renderAsConsumer({ logoInBase64: LOGO_BASE64 });

		await flush();

		expect(detailsOf(events.qrCodeGenerated)).toEqual([
			{ errorCorrectionLevel: "H", mode: "alphanumeric", version: 1 },
		]);
	});

	it('resolves level "H" for logoPath before the logo has loaded', async () => {
		stubFetch(() => createDeferred<FakeResponse>().promise);

		const { events } = renderAsConsumer({ logoPath: LOGO_PATH });

		await flush();

		expect(detailsOf(events.qrCodeGenerated)).toEqual([
			{ errorCorrectionLevel: "H", mode: "alphanumeric", version: 1 },
		]);
	});

	it("an initial failure dispatches qrCodeGenerationFailed with a message and renders no svg", async () => {
		const { events, getSvg } = renderAsConsumer({ data: "" });

		await flush();

		expect(events.qrCodeGenerationFailed).toHaveBeenCalledTimes(1);
		expect(typeof detailsOf(events.qrCodeGenerationFailed)[0]).toBe("string");
		expect(String(detailsOf(events.qrCodeGenerationFailed)[0]).length).toBeGreaterThan(0);
		expect(getSvg()).toBeNull();
		expect(events.qrCodeGenerated).not.toHaveBeenCalled();
	});

	it('an invalid id fails with a message starting "id must start with a letter"', async () => {
		const { events, getSvg } = renderAsConsumer({ id: "9lives" });

		await flush();

		expect(String(detailsOf(events.qrCodeGenerationFailed)[0])).toMatch(/^id must start with a letter/);
		expect(getSvg()).toBeNull();
	});
});

describe("QRCode reactivity", () => {
	it.each([
		{
			check: (container: Element) => container.querySelector("svg")?.getAttribute("width") === "300",
			label: "size",
			props: { size: 300 },
		},
		{
			check: (container: Element) => {
				const SVG = container.querySelector("svg");

				return SVG?.getAttribute("width") === "320" && SVG.getAttribute("height") === "180";
			},
			label: "width and height",
			props: { height: 180, width: 320 },
		},
		{
			check: (container: Element) => fillOf(container, ".svelte-qrcode-module") === "#123456",
			label: "color",
			props: { color: "#123456" },
		},
		{
			check: (container: Element) => fillOf(container, ".svelte-qrcode-module") === "#654321",
			label: "modulesColor",
			props: { modulesColor: "#654321" },
		},
		{
			check: (container: Element) => fillOf(container, ".svelte-qrcode-anchor-outer") === "#abcdef",
			label: "anchorsOuterColor",
			props: { anchorsOuterColor: "#abcdef" },
		},
		{
			check: (container: Element) => fillOf(container, ".svelte-qrcode-anchor-inner") === "#fedcba",
			label: "anchorsInnerColor",
			props: { anchorsInnerColor: "#fedcba" },
		},
		{
			check: (container: Element) =>
				fillOf(container, '[data-position="top-right"] .svelte-qrcode-anchor-outer') === "#00aa00",
			label: "anchorsColors",
			props: { anchorsColors: { topRight: { outer: "#00aa00" } } },
		},
		{
			check: (container: Element) => fillOf(container, ".svelte-qrcode-background") === "#ffeeaa",
			label: "backgroundColor",
			props: { backgroundColor: "#ffeeaa" },
		},
		{
			check: (container: Element) => fillOf(container, ".svelte-qrcode-module")?.startsWith("url(#") === true,
			label: "gradient",
			props: { gradient: LINEAR_GRADIENT },
		},
		{
			check: (container: Element) => fillOf(container, ".svelte-qrcode-background")?.startsWith("url(#") === true,
			label: "backgroundGradient",
			props: { backgroundGradient: LINEAR_GRADIENT },
		},
		{
			check: (container: Element) => container.querySelector("svg")?.getAttribute("aria-label") === "New title",
			label: "title",
			props: { title: "New title" },
		},
	] satisfies { check: (container: Element) => boolean; label: string; props: QrCodePropsInput }[])(
		"changing $label after mount re-renders and dispatches a new qrCodeGenerated",
		async ({ check, props }) => {
			const { component, container, events } = renderQrCode();

			await flush();

			const CALLS_BEFORE = events.qrCodeGenerated.mock.calls.length;

			expect(check(container)).toBe(false);

			component.$set(props);
			await flush();

			expect(check(container)).toBe(true);
			expect(events.qrCodeGenerated).toHaveBeenCalledTimes(CALLS_BEFORE + 1);
		},
	);

	it("changing a shape re-renders the module paths", async () => {
		const { component, container, events } = renderQrCode();

		await flush();

		const PATH_BEFORE = container.querySelector(".svelte-qrcode-module")?.getAttribute("d");
		const CALLS_BEFORE = events.qrCodeGenerated.mock.calls.length;

		component.$set({ shape: "circle" });
		await flush();

		expect(container.querySelector(".svelte-qrcode-module")?.getAttribute("d")).not.toBe(PATH_BEFORE);
		expect(events.qrCodeGenerated).toHaveBeenCalledTimes(CALLS_BEFORE + 1);
	});

	it("changing data dispatches the new resolved encoding", async () => {
		const { component, events } = renderQrCode();

		await flush();
		component.$set({ data: "hello", errorCorrectionLevel: "Q" });
		await flush();

		expect(detailsOf(events.qrCodeGenerated).at(-1)).toEqual({ errorCorrectionLevel: "Q", mode: "byte", version: 1 });
	});

	it("re-setting equal values does not dispatch again", async () => {
		const { component, events } = renderQrCode({ color: "#111111", gradient: LINEAR_GRADIENT, size: 200 });

		await flush();

		const CALLS_BEFORE = events.qrCodeGenerated.mock.calls.length;

		component.$set({ color: "#111111", data: DATA, size: 200 });
		await flush();
		// A new object with the same content
		component.$set({ gradient: { ...LINEAR_GRADIENT, colorStops: [...LINEAR_GRADIENT.colorStops] } });
		await flush();

		expect(events.qrCodeGenerated).toHaveBeenCalledTimes(CALLS_BEFORE);
	});

	it("a consumer re-passing equal props does not dispatch again", async () => {
		const { events, setProps } = renderAsConsumer({ anchorsColors: { topLeft: { outer: "#ff0000" } } });

		await flush();
		setProps({ anchorsColors: { topLeft: { outer: "#ff0000" } }, size: 256 });
		await flush();

		expect(events.qrCodeGenerated).toHaveBeenCalledTimes(1);
	});
});

describe("QRCode generation failure", () => {
	it("dispatches each new failure once, removes the svg, and recovers", async () => {
		const { component, events, getSvg } = renderQrCode();

		await flush();

		const GENERATED_BEFORE = events.qrCodeGenerated.mock.calls.length;

		component.$set({ data: "" });
		await flush();

		expect(events.qrCodeGenerationFailed).toHaveBeenCalledTimes(1);
		expect(getSvg()).toBeNull();

		// Same failure again
		component.$set({ size: 100 });
		await flush();

		expect(events.qrCodeGenerationFailed).toHaveBeenCalledTimes(1);

		component.$set({ data: DATA });
		await flush();

		expect(getSvg()).not.toBeNull();
		expect(events.qrCodeGenerated).toHaveBeenCalledTimes(GENERATED_BEFORE + 1);

		component.$set({ data: "" });
		await flush();

		expect(events.qrCodeGenerationFailed).toHaveBeenCalledTimes(2);
	});
});

describe("QRCode logoPath", () => {
	it("first qrCodeGenerated without the logo, then qrCodeRegeneratedWithLogo once for the first render with it", async () => {
		const FETCH = stubFetch(() => okLogo());
		const { container, events, setProps } = renderAsConsumer({ logoPath: LOGO_PATH });

		await vi.waitFor(() => expect(events.qrCodeRegeneratedWithLogo).toHaveBeenCalledTimes(1));

		expect(FETCH).toHaveBeenCalledTimes(1);
		expect(FETCH.mock.calls[0]?.[0]).toBe(LOGO_PATH);
		expect(events.qrCodeGenerated).toHaveBeenCalledTimes(1);
		expect(detailsOf(events.qrCodeRegeneratedWithLogo)).toEqual([
			{ errorCorrectionLevel: "H", mode: "alphanumeric", version: 1 },
		]);
		expect(container.querySelector("image")?.getAttribute("href")).toBe(FETCHED_LOGO_DATA_URL);

		setProps({ size: 300 });
		await flush();

		expect(events.qrCodeRegeneratedWithLogo).toHaveBeenCalledTimes(1);
		expect(events.qrCodeGenerated).toHaveBeenCalledTimes(2);
		expect(FETCH).toHaveBeenCalledTimes(1);
	});

	it("renders without the logo while it loads", async () => {
		stubFetch(() => createDeferred<FakeResponse>().promise);

		const { container, getSvg } = renderQrCode({ logoPath: LOGO_PATH });

		await flush();

		expect(getSvg()).not.toBeNull();
		expect(container.querySelector("image")).toBeNull();
	});

	it("fetches nothing when logoInBase64 is set", async () => {
		const FETCH = stubFetch(() => okLogo());
		const { container } = renderQrCode({ logoInBase64: LOGO_BASE64, logoPath: LOGO_PATH });

		await flush();

		expect(FETCH).not.toHaveBeenCalled();
		expect(container.querySelector("image")?.getAttribute("href")).toBe(LOGO_BASE64);
	});

	it("changing logoPath aborts the previous fetch and ignores its late result", async () => {
		const RESPONSE_A = createDeferred<FakeResponse>();
		const RESPONSE_B = createDeferred<FakeResponse>();
		// The stub keeps resolving after abort, as a response already on its way would
		const FETCH = stubFetch((path) => (path === "/a.png" ? RESPONSE_A.promise : RESPONSE_B.promise), {
			shouldIgnoreAbort: true,
		});

		const { component, container } = renderQrCode({ logoPath: "/a.png" });

		await flush();
		component.$set({ logoPath: "/b.png" });
		await flush();

		expect(signalOfCall(FETCH, 0)?.aborted).toBe(true);
		expect(signalOfCall(FETCH, 1)?.aborted).toBe(false);

		RESPONSE_B.resolve(createLogoResponse({ body: ["BBB"] }));
		await vi.waitFor(() =>
			expect(container.querySelector("image")?.getAttribute("href")).toBe(FETCHED_LOGO_B_DATA_URL),
		);

		RESPONSE_A.resolve(createLogoResponse({ body: ["AAA"] }));
		await flush();
		await flush();

		expect(container.querySelector("image")?.getAttribute("href")).toBe(FETCHED_LOGO_B_DATA_URL);
	});

	it("destroying the component aborts the fetch", async () => {
		const FETCH = stubFetch(() => createDeferred<FakeResponse>().promise);
		const { unmount } = renderQrCode({ logoPath: LOGO_PATH });

		await flush();
		unmount();

		expect(signalOfCall(FETCH, 0)?.aborted).toBe(true);
	});

	it("a failed fetch logs an error and keeps rendering without the logo", async () => {
		const CONSOLE_ERROR = vi.spyOn(console, "error").mockImplementation(() => undefined);

		stubFetch(() => Promise.resolve(createLogoResponse({ status: 404 })));

		const { container, events, getSvg } = renderQrCode({ logoPath: LOGO_PATH });

		await vi.waitFor(() => expect(CONSOLE_ERROR).toHaveBeenCalled());
		await flush();

		expect(getSvg()).not.toBeNull();
		expect(container.querySelector("image")).toBeNull();
		expect(events.qrCodeRegeneratedWithLogo).not.toHaveBeenCalled();
	});
});

describe("QRCode shouldWaitForLogo", () => {
	it("renders nothing and dispatches nothing until the logo loads, then renders with it", async () => {
		const URLS = stubObjectUrls();
		const RESPONSE = createDeferred<FakeResponse>();

		stubFetch(() => RESPONSE.promise);

		const { container, events, getSvg } = renderAsConsumer({
			logoPath: LOGO_PATH,
			shouldGenerateDownloadUrl: true,
			shouldWaitForLogo: true,
		});

		await flush();

		expect(getSvg()).toBeNull();
		expect(events.qrCodeGenerated).not.toHaveBeenCalled();
		expect(events.qrCodeRegeneratedWithLogo).not.toHaveBeenCalled();
		expect(events.qrCodeGenerationFailed).not.toHaveBeenCalled();
		expect(events.downloadUrlGenerated).not.toHaveBeenCalled();
		expect(URLS.created).toEqual([]);

		RESPONSE.resolve(createLogoResponse());

		await vi.waitFor(() => expect(getSvg()).not.toBeNull());
		await vi.waitFor(() => expect(events.downloadUrlGenerated).toHaveBeenCalledTimes(1));

		expect(container.querySelector("image")?.getAttribute("href")).toBe(FETCHED_LOGO_DATA_URL);
		expect(detailsOf(events.qrCodeRegeneratedWithLogo)).toEqual([
			{ errorCorrectionLevel: "H", mode: "alphanumeric", version: 1 },
		]);
		expect(events.qrCodeGenerated).not.toHaveBeenCalled();
	});

	it("becomes visible without the logo when the fetch fails (404)", async () => {
		vi.spyOn(console, "error").mockImplementation(() => undefined);
		stubFetch(() => Promise.resolve(createLogoResponse({ status: 404 })));

		const { container, events, getSvg } = renderAsConsumer({ logoPath: LOGO_PATH, shouldWaitForLogo: true });

		await vi.waitFor(() => expect(getSvg()).not.toBeNull());

		expect(container.querySelector("image")).toBeNull();
		expect(events.qrCodeGenerated).toHaveBeenCalledTimes(1);
		expect(events.qrCodeRegeneratedWithLogo).not.toHaveBeenCalled();
	});

	it("hides again for each new logoPath: A (failed), then B, then A until A's new fetch settles", async () => {
		vi.spyOn(console, "error").mockImplementation(() => undefined);

		const PENDING: { path: string; response: ReturnType<typeof createDeferred<FakeResponse>> }[] = [];

		stubFetch((path) => {
			const RESPONSE = createDeferred<FakeResponse>();

			PENDING.push({ path, response: RESPONSE });

			return RESPONSE.promise;
		});

		const { component, container, getSvg } = renderQrCode({ logoPath: "/a.png", shouldWaitForLogo: true });

		await flush();
		expect(getSvg()).toBeNull();

		PENDING[0]?.response.resolve(createLogoResponse({ status: 404 }));
		await vi.waitFor(() => expect(getSvg()).not.toBeNull());

		component.$set({ logoPath: "/b.png" });
		await flush();
		expect(getSvg()).toBeNull();

		PENDING[1]?.response.resolve(createLogoResponse({ body: ["BBB"] }));
		await vi.waitFor(() =>
			expect(container.querySelector("image")?.getAttribute("href")).toBe(FETCHED_LOGO_B_DATA_URL),
		);

		component.$set({ logoPath: "/a.png" });
		await flush();

		expect(PENDING.map((entry) => entry.path)).toEqual(["/a.png", "/b.png", "/a.png"]);
		expect(getSvg()).toBeNull();

		PENDING[2]?.response.resolve(createLogoResponse({ status: 404 }));
		await vi.waitFor(() => expect(getSvg()).not.toBeNull());
		expect(container.querySelector("image")).toBeNull();
	});

	it("without shouldWaitForLogo the code renders at once", async () => {
		stubFetch(() => createDeferred<FakeResponse>().promise);

		const { events, getSvg } = renderAsConsumer({ logoPath: LOGO_PATH });

		await flush();

		expect(getSvg()).not.toBeNull();
		expect(events.qrCodeGenerated).toHaveBeenCalledTimes(1);
	});
});

describe("QRCode download URL", () => {
	it("generates nothing unless shouldGenerateDownloadUrl", async () => {
		const URLS = stubObjectUrls();
		const { events } = renderQrCode();

		await flush();

		expect(URLS.created).toEqual([]);
		expect(events.downloadUrlGenerated).not.toHaveBeenCalled();
	});

	it("dispatches downloadUrlGenerated with the URL of the fixed-size SVG", async () => {
		const URLS = stubObjectUrls();
		const { events } = renderQrCode({ isResponsive: true, shouldGenerateDownloadUrl: true, size: 300 });

		await vi.waitFor(() => expect(events.downloadUrlGenerated).toHaveBeenCalledTimes(1));

		const SVG_TEXT = await readBlobText(URLS.created[0]?.blob);

		expect(detailsOf(events.downloadUrlGenerated)).toEqual([{ fileFormat: "svg", url: URLS.created[0]?.url }]);
		expect(URLS.created[0]?.blob.type).toBe("image/svg+xml");
		expect(SVG_TEXT).toContain('width="300"');
		expect(SVG_TEXT).toContain('height="300"');
	});

	it("dispatches a new URL for each new result and revokes the previous one", async () => {
		const URLS = stubObjectUrls();
		const { component, events } = renderQrCode({ shouldGenerateDownloadUrl: true });

		await vi.waitFor(() => expect(events.downloadUrlGenerated).toHaveBeenCalledTimes(1));

		const FIRST_URL = URLS.created[0]?.url;

		component.$set({ color: "#123456" });
		await vi.waitFor(() => expect(events.downloadUrlGenerated).toHaveBeenCalledTimes(2));

		expect(URLS.revoked).toContain(FIRST_URL);
		expect(URLS.getLiveUrls()).toEqual([(detailsOf(events.downloadUrlGenerated)[1] as { url: string }).url]);
	});

	it("a format change dispatches the new format and revokes the old URL", async () => {
		const URLS = stubObjectUrls();

		stubCanvas();
		useImages("load");

		const { component, events } = renderQrCode({ shouldGenerateDownloadUrl: true });

		await vi.waitFor(() => expect(events.downloadUrlGenerated).toHaveBeenCalledTimes(1));

		const SVG_URL = URLS.created[0]?.url;

		component.$set({ downloadUrlFileFormat: "png" });
		await vi.waitFor(() => expect(events.downloadUrlGenerated).toHaveBeenCalledTimes(2));

		const PNG_DETAIL = detailsOf(events.downloadUrlGenerated)[1] as { fileFormat: string; url: string };

		expect(PNG_DETAIL.fileFormat).toBe("png");
		expect(URLS.created.find((entry) => entry.url === PNG_DETAIL.url)?.blob.type).toBe("image/png");
		expect(URLS.revoked).toContain(SVG_URL);
		expect(URLS.getLiveUrls()).toEqual([PNG_DETAIL.url]);
	});

	it("destroying the component revokes the current URL", async () => {
		const URLS = stubObjectUrls();
		const { events, unmount } = renderQrCode({ shouldGenerateDownloadUrl: true });

		await vi.waitFor(() => expect(events.downloadUrlGenerated).toHaveBeenCalledTimes(1));
		unmount();

		expect(URLS.created).toHaveLength(1);
		expect(URLS.getLiveUrls()).toEqual([]);
	});

	it("a newer conversion aborts the in-flight one; only the newest URL is dispatched and stays alive", async () => {
		const URLS = stubObjectUrls();
		const IMAGES = useImages("manual");

		stubCanvas();

		const { component, events } = renderQrCode({ downloadUrlFileFormat: "png", shouldGenerateDownloadUrl: true });

		await vi.waitFor(() => expect(IMAGES.pending.length).toBeGreaterThan(0));
		component.$set({ data: "HELLO AGAIN" });
		await flush();
		// Settles the superseded conversion's image too, as a browser that already finished loading it would
		IMAGES.settleAll("load");

		await vi.waitFor(() => expect(events.downloadUrlGenerated).toHaveBeenCalled());
		IMAGES.settleAll("load");
		await flush();
		await flush();

		const DETAILS = detailsOf(events.downloadUrlGenerated) as { url: string }[];

		expect(DETAILS).toHaveLength(1);
		expect(URLS.getLiveUrls()).toEqual([DETAILS[0]?.url]);
		expect(events.downloadUrlGenerationFailed).not.toHaveBeenCalled();
	});

	it("a conversion that completes after a newer one started is revoked, not dispatched", async () => {
		let startNewerConversion: () => void = () => undefined;
		const URLS = stubObjectUrls((entry) => {
			if (entry.blob.type !== "image/png") return;

			// The first raster URL exists: start a newer conversion before the component handles this one
			startNewerConversion();
			startNewerConversion = () => undefined;
		});

		stubCanvas();
		useImages("load");

		const { component, events } = renderQrCode({ downloadUrlFileFormat: "png", shouldGenerateDownloadUrl: true });

		startNewerConversion = () => component.$set({ color: "#123456" });

		await vi.waitFor(() => expect(events.downloadUrlGenerated).toHaveBeenCalledTimes(1));
		await flush();
		await flush();

		const RASTER_URLS = URLS.created.filter((entry) => entry.blob.type === "image/png").map((entry) => entry.url);

		expect(RASTER_URLS).toHaveLength(2);
		expect(detailsOf(events.downloadUrlGenerated)).toEqual([{ fileFormat: "png", url: RASTER_URLS[1] }]);
		expect(URLS.getLiveUrls()).toEqual([RASTER_URLS[1]]);
	});

	it("a conversion still running at destroy leaves no live URL and dispatches nothing", async () => {
		const URLS = stubObjectUrls();
		const IMAGES = useImages("manual");

		stubCanvas();

		const { events, unmount } = renderQrCode({ downloadUrlFileFormat: "png", shouldGenerateDownloadUrl: true });

		await vi.waitFor(() => expect(IMAGES.pending.length).toBeGreaterThan(0));
		unmount();
		IMAGES.settleAll("load");
		await flush();
		await flush();

		expect(URLS.getLiveUrls()).toEqual([]);
		expect(events.downloadUrlGenerated).not.toHaveBeenCalled();
		expect(events.downloadUrlGenerationFailed).not.toHaveBeenCalled();
	});

	it("a conversion failure dispatches downloadUrlGenerationFailed with a message", async () => {
		vi.spyOn(console, "error").mockImplementation(() => undefined);
		stubObjectUrls();
		stubCanvas({ hasNullContext: true });
		useImages("load");

		const { events, getSvg } = renderQrCode({ downloadUrlFileFormat: "png", shouldGenerateDownloadUrl: true });

		await vi.waitFor(() => expect(events.downloadUrlGenerationFailed).toHaveBeenCalledTimes(1));

		expect(String(detailsOf(events.downloadUrlGenerationFailed)[0]).length).toBeGreaterThan(0);
		expect(events.downloadUrlGenerated).not.toHaveBeenCalled();
		expect(getSvg()).not.toBeNull();
	});

	it("isResponsive still sizes raster output from width and height", async () => {
		stubObjectUrls();

		const CANVAS = stubCanvas();

		useImages("load");

		const { events } = renderQrCode({
			downloadUrlFileFormat: "png",
			height: 200,
			isResponsive: true,
			shouldGenerateDownloadUrl: true,
			width: 300,
		});

		await vi.waitFor(() => expect(events.downloadUrlGenerated).toHaveBeenCalledTimes(1));

		expect(CANVAS.canvasSizesAtDraw).toEqual([{ height: 200, width: 300 }]);
	});

	it("a generation failure after a dispatched URL revokes it and dispatches downloadUrlGenerationFailed", async () => {
		const URLS = stubObjectUrls();
		const { component, events } = renderQrCode({ shouldGenerateDownloadUrl: true });

		await vi.waitFor(() => expect(events.downloadUrlGenerated).toHaveBeenCalledTimes(1));

		component.$set({ data: "" });
		await vi.waitFor(() => expect(events.downloadUrlGenerationFailed).toHaveBeenCalledTimes(1));

		expect(URLS.created).toHaveLength(1);
		expect(URLS.getLiveUrls()).toEqual([]);
		expect(String(detailsOf(events.downloadUrlGenerationFailed)[0])).toContain("QR code generation failed");
	});
});

describe("QRCode warnings", () => {
	function warnings(spy: { mock: { calls: unknown[][] } }): string[] {
		return spy.mock.calls.map((call: unknown[]) => call.map(String).join(" "));
	}

	it("warns, prefixed QRCode:, only when the warning list changes", async () => {
		const CONSOLE_WARN = vi.spyOn(console, "warn").mockImplementation(() => undefined);
		const { component } = renderQrCode({ anchorsOuterShape: "circle" });

		await flush();

		expect(warnings(CONSOLE_WARN)).toHaveLength(1);
		expect(warnings(CONSOLE_WARN)[0]).toMatch(/^QRCode:/);
		expect(warnings(CONSOLE_WARN)[0]).toContain('anchorsOuterShape "circle"');

		// Same warning list
		component.$set({ size: 300 });
		await flush();

		expect(warnings(CONSOLE_WARN)).toHaveLength(1);

		// Empty list, then the warning again
		component.$set({ anchorsInnerShape: "circle" });
		await flush();
		component.$set({ anchorsInnerShape: "square" });
		await flush();

		expect(warnings(CONSOLE_WARN)).toHaveLength(2);
	});

	it("warns when the logo is too large", async () => {
		const CONSOLE_WARN = vi.spyOn(console, "warn").mockImplementation(() => undefined);

		renderQrCode({ logoInBase64: LOGO_BASE64, logoSize: 60 });
		await flush();

		expect(warnings(CONSOLE_WARN).some((warning) => /^QRCode:.*logo/i.test(warning))).toBe(true);
	});

	it("does not warn for a plain code", async () => {
		const CONSOLE_WARN = vi.spyOn(console, "warn").mockImplementation(() => undefined);

		renderQrCode();
		await flush();

		expect(CONSOLE_WARN).not.toHaveBeenCalled();
	});
});
