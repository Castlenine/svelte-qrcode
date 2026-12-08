import type {
	DownloadUrlGeneratedCallback,
	DownloadUrlGenerationFailedCallback,
	Gradient,
	QrCodeGeneratedCallback,
	QrCodeGenerationFailedCallback,
	QrCodeProps,
} from "#lib/index.js";
import type { FakeResponse, ImageLoadingStub } from "#test-helpers/browser-stubs.js";
import type { Mock } from "vitest";

import { tick } from "svelte";

import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/svelte";

import PackageDefault from "#lib/index.js";

import QRCodeConsumer from "#test-helpers/QRCodeConsumer.svelte";
import {
	createDeferred,
	createLogoResponse,
	readBlobText,
	stubCanvas,
	stubFetch,
	stubImageLoading,
	stubObjectUrls,
} from "#test-helpers/browser-stubs.js";

import { DEFAULT_QR_CODE_PROPS } from "./defaults.js";
import QRCode from "./QRCode.svelte";
import { buildQrCode } from "./build.js";

// ─── Types ──────────────────────────────────────────────────────────────────────

type QrCodePropsInput = Partial<QrCodeProps>;

/** One spy per callback prop. */
interface CallbackSpies {
	onDownloadUrlGenerated: Mock<DownloadUrlGeneratedCallback>;
	onDownloadUrlGenerationFailed: Mock<DownloadUrlGenerationFailedCallback>;
	onQrCodeGenerated: Mock<QrCodeGeneratedCallback>;
	onQrCodeGenerationFailed: Mock<QrCodeGenerationFailedCallback>;
	onQrCodeRegeneratedWithLogo: Mock<QrCodeGeneratedCallback>;
}

// ─── Fixtures ───────────────────────────────────────────────────────────────────

const DATA = "HELLO";
const LOGO_PATH = "/logo.png";
const LOGO_BASE64 = "data:image/png;base64,TE9HTw==";
// base64 of the default stub logo body "PNGDATA"
const FETCHED_LOGO_DATA_URL = "data:image/png;base64,UE5HREFUQQ==";
// base64 of "BBB"
const FETCHED_LOGO_B_DATA_URL = "data:image/png;base64,QkJC";
const SVG_NAMESPACE = "http://www.w3.org/2000/svg";
const REVOKED_AFTER_FAILURE_PREFIX = "The QR code generation failed, so the previous download URL was revoked: ";
const ENCODING_H = { errorCorrectionLevel: "H", mode: "alphanumeric", version: 1 } as const;
const ENCODING_M = { errorCorrectionLevel: "M", mode: "alphanumeric", version: 1 } as const;

const CALLBACK_NAMES: readonly (keyof CallbackSpies)[] = [
	"onDownloadUrlGenerated",
	"onDownloadUrlGenerationFailed",
	"onQrCodeGenerated",
	"onQrCodeGenerationFailed",
	"onQrCodeRegeneratedWithLogo",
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

function createCallbackSpies(): CallbackSpies {
	return {
		onDownloadUrlGenerated: vi.fn<DownloadUrlGeneratedCallback>(),
		onDownloadUrlGenerationFailed: vi.fn<DownloadUrlGenerationFailedCallback>(),
		onQrCodeGenerated: vi.fn<QrCodeGeneratedCallback>(),
		onQrCodeGenerationFailed: vi.fn<QrCodeGenerationFailedCallback>(),
		onQrCodeRegeneratedWithLogo: vi.fn<QrCodeGeneratedCallback>(),
	};
}

/** Mounts `QRCode` directly, with a spy on every callback prop (no snippets). */
function renderQrCode(props: QrCodePropsInput = {}) {
	const CALLBACKS = createCallbackSpies();
	const RESULT = render(QRCode, { data: DATA, ...CALLBACKS, ...props });

	return { ...RESULT, callbacks: CALLBACKS, getSvg: () => RESULT.container.querySelector("svg") };
}

/**
 * Mounts `QRCode` inside `QRCodeConsumer`: `downloadUrl` bound to the parent's state, `loading` / `failed` snippets
 * passed, and the child unmountable on its own.
 */
function renderAsConsumer(props: QrCodePropsInput = {}, initialDownloadUrl?: string) {
	const CALLBACKS = createCallbackSpies();
	const DOWNLOAD_URL_WRITES = vi.fn<(downloadUrl: string | undefined) => void>();
	let currentProps: QrCodeProps = { data: DATA, ...CALLBACKS, ...props };
	const RESULT = render(QRCodeConsumer, {
		initialDownloadUrl,
		onDownloadUrlWrite: DOWNLOAD_URL_WRITES,
		qrCodeProps: currentProps,
	});

	async function setProps(changes: QrCodePropsInput): Promise<void> {
		currentProps = { ...currentProps, ...changes };
		await RESULT.rerender({ qrCodeProps: currentProps });
	}

	/** The parent's bound `downloadUrl`, `undefined` included. */
	function getDownloadUrl(): string | null | undefined {
		const OUTPUT = screen.getByTestId("download-url");

		return OUTPUT.dataset.isUndefined === "true" ? undefined : OUTPUT.textContent;
	}

	return {
		...RESULT,
		callbacks: CALLBACKS,
		/** Every value `QRCode` wrote to the bound `downloadUrl`, in order. */
		getDownloadUrlWrites: () => DOWNLOAD_URL_WRITES.mock.calls.map(([downloadUrl]) => downloadUrl),
		getDownloadUrl,
		getSvg: () => RESULT.container.querySelector("svg"),
		setProps,
		setQrCodeShown: (isQrCodeShown: boolean) => RESULT.rerender({ isQrCodeShown }),
	};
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

function callCounts(callbacks: CallbackSpies): Record<keyof CallbackSpies, number> {
	return Object.fromEntries(CALLBACK_NAMES.map((name) => [name, callbacks[name].mock.calls.length])) as Record<
		keyof CallbackSpies,
		number
	>;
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

	it("renders exactly one svg whose descendants all live in the SVG namespace", async () => {
		const { container } = renderQrCode({ gradient: LINEAR_GRADIENT, logoInBase64: LOGO_BASE64, title: "Pay me" });

		await flush();

		const DESCENDANTS = [...container.querySelectorAll("svg *")];

		expect(container.querySelectorAll("svg")).toHaveLength(1);
		expect(container.querySelector("svg")?.namespaceURI).toBe(SVG_NAMESPACE);
		expect(DESCENDANTS.length).toBeGreaterThan(3);
		expect(DESCENDANTS.filter((element) => element.namespaceURI !== SVG_NAMESPACE)).toEqual([]);
	});

	it("uses title as the accessible name and first <title> child", async () => {
		const { getSvg } = renderQrCode({ title: "Pay me" });

		await flush();

		expect(screen.getByRole("img", { name: "Pay me" })).toBe(getSvg());
		expect(getSvg()?.firstElementChild?.tagName).toBe("title");
		expect(getSvg()?.firstElementChild?.textContent).toBe("Pay me");
	});

	it("sets id on the svg", async () => {
		const { getSvg } = renderQrCode({ id: "my-code" });

		await flush();

		expect(getSvg()?.getAttribute("id")).toBe("my-code");
	});

	it("isResponsive renders an svg with a viewBox and no width or height", async () => {
		const { getSvg } = renderQrCode({ isResponsive: true, size: 300 });

		await flush();

		expect(getSvg()?.hasAttribute("width")).toBe(false);
		expect(getSvg()?.hasAttribute("height")).toBe(false);
		expect(getSvg()?.getAttribute("viewBox")).toBeTruthy();
	});

	it("the package default export renders the same component", async () => {
		const { container } = render(PackageDefault, { data: DATA });

		await flush();

		expect(container.querySelector('svg[role="img"]')).not.toBeNull();
	});

	it.each([
		{ label: "a title with & < > \" '", props: { title: `Tom & Jerry <say> "hi" 'there'` } },
		{ label: "an id", props: { id: "my-code" } },
		{ label: "a gradient", props: { gradient: LINEAR_GRADIENT } },
		{
			label: "an id, a title and both gradients",
			props: { backgroundGradient: LINEAR_GRADIENT, gradient: LINEAR_GRADIENT, id: "my-code", title: "A & B" },
		},
	] satisfies { label: string; props: QrCodePropsInput }[])(
		"with $label and no rest attributes, the mounted svg is exactly the markup buildQrCode returns",
		async ({ props }) => {
			const BUILT = buildQrCode({ ...DEFAULT_QR_CODE_PROPS, data: DATA, ...props }, "");
			// Parsed by the same HTML parser, so both sides serialize the same way (`<rect/>` becomes `<rect></rect>`)
			const EXPECTED = document.createElement("div");

			EXPECTED.innerHTML = BUILT.isSuccess ? BUILT.svg : "";

			const { getSvg } = renderQrCode(props);

			await flush();

			expect(EXPECTED.children).toHaveLength(1);
			expect(getSvg()?.outerHTML).toBe(EXPECTED.firstElementChild?.outerHTML);
		},
	);

	it("a color payload injects no element into the DOM", async () => {
		const { container } = renderQrCode({ color: '"/><img src=x onerror=alert(1)>' });

		await flush();

		expect(container.querySelector("img, script, [onerror]")).toBeNull();
	});
});

describe("QRCode forwarded svg attributes", () => {
	it("forwards class, style, data-* and aria-describedby to the svg", async () => {
		const { getSvg } = renderQrCode({
			"aria-describedby": "help",
			class: "my-code",
			"data-kind": "payment",
			style: "border: 1px solid red",
		});

		await flush();

		expect(getSvg()?.getAttribute("class")).toBe("my-code");
		expect(getSvg()?.getAttribute("style")).toContain("border: 1px solid red");
		expect(getSvg()?.getAttribute("data-kind")).toBe("payment");
		expect(getSvg()?.getAttribute("aria-describedby")).toBe("help");
	});

	it("forwards an event handler to the svg", async () => {
		const HANDLE_CLICK = vi.fn();
		const { getSvg } = renderQrCode({ onclick: HANDLE_CLICK });

		await flush();
		await fireEvent.click(getSvg() as SVGSVGElement);

		expect(HANDLE_CLICK).toHaveBeenCalledTimes(1);
	});

	it("keeps forwarded attributes through a re-render", async () => {
		const { getSvg, rerender } = renderQrCode({ class: "my-code" });

		await flush();
		await rerender({ color: "#123456" });
		await flush();

		expect(getSvg()?.getAttribute("class")).toBe("my-code");
	});

	it("an untyped consumer's role, aria-label, xmlns, version and viewBox never reach the DOM", async () => {
		const BASELINE = renderQrCode();

		await flush();

		const BASELINE_VIEW_BOX = BASELINE.getSvg()?.getAttribute("viewBox");

		BASELINE.unmount();

		const { getSvg } = renderQrCode({
			"aria-label": "Hijacked",
			role: "button",
			version: "2.0",
			viewBox: "0 0 1 1",
			xmlns: "http://example.com/not-svg",
		} as unknown as QrCodePropsInput);

		await flush();

		expect(getSvg()?.getAttribute("role")).toBe("img");
		expect(getSvg()?.getAttribute("aria-label")).toBe("QR code");
		expect(getSvg()?.getAttribute("version")).toBe("1.1");
		expect(getSvg()?.getAttribute("viewBox")).toBe(BASELINE_VIEW_BOX);
		expect(getSvg()?.getAttribute("xmlns")).toBe(SVG_NAMESPACE);
	});
});

describe("QRCode first generation callbacks", () => {
	it("calls onQrCodeGenerated once while render mounts it, with no extra tick", () => {
		const { callbacks } = renderQrCode();

		expect(detailsOf(callbacks.onQrCodeGenerated)).toEqual([ENCODING_M]);
	});

	it("calls onQrCodeGenerationFailed once while render mounts an invalid code", () => {
		const { callbacks } = renderQrCode({ data: "" });

		expect(callbacks.onQrCodeGenerationFailed).toHaveBeenCalledTimes(1);
	});

	it("calls onQrCodeGenerated once on the first render with the resolved encoding", async () => {
		const { callbacks } = renderAsConsumer();

		await flush();

		expect(detailsOf(callbacks.onQrCodeGenerated)).toEqual([ENCODING_M]);
		expect(callbacks.onQrCodeGenerationFailed).not.toHaveBeenCalled();
	});

	it('resolves level "H" for logoInBase64', async () => {
		const { callbacks } = renderAsConsumer({ logoInBase64: LOGO_BASE64 });

		await flush();

		expect(detailsOf(callbacks.onQrCodeGenerated)).toEqual([ENCODING_H]);
	});

	it('resolves level "H" for logoPath before the logo has loaded', async () => {
		stubFetch(() => createDeferred<FakeResponse>().promise);

		const { callbacks } = renderAsConsumer({ logoPath: LOGO_PATH });

		await flush();

		expect(detailsOf(callbacks.onQrCodeGenerated)).toEqual([ENCODING_H]);
	});

	it("an initial failure calls onQrCodeGenerationFailed with a message and renders no svg", async () => {
		const { callbacks, getSvg } = renderAsConsumer({ data: "" });

		await flush();

		expect(callbacks.onQrCodeGenerationFailed).toHaveBeenCalledTimes(1);
		expect(typeof detailsOf(callbacks.onQrCodeGenerationFailed)[0]).toBe("string");
		expect(String(detailsOf(callbacks.onQrCodeGenerationFailed)[0]).length).toBeGreaterThan(0);
		expect(getSvg()).toBeNull();
		expect(callbacks.onQrCodeGenerated).not.toHaveBeenCalled();
	});

	it('an invalid id fails with a message starting "id must start with a letter"', async () => {
		const { callbacks, getSvg } = renderAsConsumer({ id: "9lives" });

		await flush();

		expect(String(detailsOf(callbacks.onQrCodeGenerationFailed)[0])).toMatch(/^id must start with a letter/);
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
		"changing $label after mount re-renders and calls onQrCodeGenerated again",
		async ({ check, props }) => {
			const { callbacks, container, rerender } = renderQrCode();

			await flush();

			const CALLS_BEFORE = callbacks.onQrCodeGenerated.mock.calls.length;

			expect(check(container)).toBe(false);

			await rerender(props);
			await flush();

			expect(check(container)).toBe(true);
			expect(callbacks.onQrCodeGenerated).toHaveBeenCalledTimes(CALLS_BEFORE + 1);
		},
	);

	it("changing a shape re-renders the module paths", async () => {
		const { callbacks, container, rerender } = renderQrCode();

		await flush();

		const PATH_BEFORE = container.querySelector(".svelte-qrcode-module")?.getAttribute("d");
		const CALLS_BEFORE = callbacks.onQrCodeGenerated.mock.calls.length;

		await rerender({ shape: "circle" });
		await flush();

		expect(container.querySelector(".svelte-qrcode-module")?.getAttribute("d")).not.toBe(PATH_BEFORE);
		expect(callbacks.onQrCodeGenerated).toHaveBeenCalledTimes(CALLS_BEFORE + 1);
	});

	it("changing data calls onQrCodeGenerated with the new resolved encoding", async () => {
		const { callbacks, rerender } = renderQrCode();

		await flush();
		await rerender({ data: "hello", errorCorrectionLevel: "Q" });
		await flush();

		expect(detailsOf(callbacks.onQrCodeGenerated).at(-1)).toEqual({
			errorCorrectionLevel: "Q",
			mode: "byte",
			version: 1,
		});
	});

	it("re-setting equal values calls nothing again", async () => {
		const { callbacks, rerender } = renderQrCode({ color: "#111111", gradient: LINEAR_GRADIENT, size: 200 });

		await flush();

		const COUNTS_BEFORE = callCounts(callbacks);

		await rerender({ color: "#111111", data: DATA, size: 200 });
		await flush();
		// A new object with the same content
		await rerender({ gradient: { ...LINEAR_GRADIENT, colorStops: [...LINEAR_GRADIENT.colorStops] } });
		await flush();

		expect(callCounts(callbacks)).toEqual(COUNTS_BEFORE);
		expect(COUNTS_BEFORE.onQrCodeGenerated).toBe(1);
	});

	it("a consumer re-passing equal props calls nothing again", async () => {
		const { callbacks, setProps } = renderAsConsumer({ anchorsColors: { topLeft: { outer: "#ff0000" } } });

		await flush();
		await setProps({ anchorsColors: { topLeft: { outer: "#ff0000" } }, size: 256 });
		await flush();

		expect(callbacks.onQrCodeGenerated).toHaveBeenCalledTimes(1);
	});

	it("changing only a forwarded attribute calls nothing", async () => {
		const { callbacks, rerender } = renderQrCode({ class: "a" });

		await flush();
		await rerender({ class: "b" });
		await flush();

		expect(callbacks.onQrCodeGenerated).toHaveBeenCalledTimes(1);
	});
});

describe("QRCode generation failure", () => {
	it("calls each new failure once, removes the svg, and recovers", async () => {
		const { callbacks, getSvg, rerender } = renderQrCode();

		await flush();

		const GENERATED_BEFORE = callbacks.onQrCodeGenerated.mock.calls.length;

		await rerender({ data: "" });
		await flush();

		expect(callbacks.onQrCodeGenerationFailed).toHaveBeenCalledTimes(1);
		expect(getSvg()).toBeNull();

		// Same failure again
		await rerender({ size: 100 });
		await flush();

		expect(callbacks.onQrCodeGenerationFailed).toHaveBeenCalledTimes(1);

		await rerender({ data: DATA });
		await flush();

		expect(getSvg()).not.toBeNull();
		expect(callbacks.onQrCodeGenerated).toHaveBeenCalledTimes(GENERATED_BEFORE + 1);

		await rerender({ data: "" });
		await flush();

		expect(callbacks.onQrCodeGenerationFailed).toHaveBeenCalledTimes(2);
	});

	it("renders the failed snippet with the message instead of the svg", async () => {
		const { callbacks, getSvg } = renderAsConsumer({ data: "" });

		await flush();

		const MESSAGE = String(detailsOf(callbacks.onQrCodeGenerationFailed)[0]);

		expect(getSvg()).toBeNull();
		expect(MESSAGE.length).toBeGreaterThan(0);
		expect(screen.getByTestId("failed").textContent).toBe(MESSAGE);
	});

	it("a different failure calls again and the failed snippet shows the newest message", async () => {
		const { callbacks, setProps } = renderAsConsumer({ data: "" });

		await flush();

		const FIRST_MESSAGE = String(detailsOf(callbacks.onQrCodeGenerationFailed)[0]);

		await setProps({ data: DATA, id: "9lives" });
		await flush();

		const MESSAGES = detailsOf(callbacks.onQrCodeGenerationFailed).map(String);

		expect(MESSAGES).toHaveLength(2);
		expect(MESSAGES[1]).toMatch(/^id must start with a letter/);
		expect(MESSAGES[1]).not.toBe(FIRST_MESSAGE);
		expect(screen.getByTestId("failed").textContent).toBe(MESSAGES[1]);
	});

	it("removes the failed snippet once the generation recovers", async () => {
		const { callbacks, getSvg, setProps } = renderAsConsumer({ data: "" });

		await flush();
		await setProps({ data: DATA });
		await flush();

		expect(screen.queryByTestId("failed")).toBeNull();
		expect(getSvg()).not.toBeNull();
		expect(detailsOf(callbacks.onQrCodeGenerated)).toEqual([ENCODING_M]);
	});

	it("renders nothing in place of the code without a failed snippet", async () => {
		const { container } = renderQrCode({ data: "" });

		await flush();

		expect(container.innerHTML.replaceAll("<!---->", "").trim()).toBe("");
	});
});

describe("QRCode logoPath", () => {
	it("first onQrCodeGenerated without the logo, then onQrCodeRegeneratedWithLogo once for the first render with it", async () => {
		const FETCH = stubFetch(() => okLogo());
		const { callbacks, container, setProps } = renderAsConsumer({ logoPath: LOGO_PATH });

		await vi.waitFor(() => expect(callbacks.onQrCodeRegeneratedWithLogo).toHaveBeenCalledTimes(1));

		expect(FETCH).toHaveBeenCalledTimes(1);
		expect(FETCH.mock.calls[0]?.[0]).toBe(LOGO_PATH);
		expect(callbacks.onQrCodeGenerated).toHaveBeenCalledTimes(1);
		expect(detailsOf(callbacks.onQrCodeRegeneratedWithLogo)).toEqual([ENCODING_H]);
		expect(container.querySelector("image")?.getAttribute("href")).toBe(FETCHED_LOGO_DATA_URL);

		await setProps({ size: 300 });
		await flush();

		expect(callbacks.onQrCodeRegeneratedWithLogo).toHaveBeenCalledTimes(1);
		expect(callbacks.onQrCodeGenerated).toHaveBeenCalledTimes(2);
		expect(FETCH).toHaveBeenCalledTimes(1);
	});

	it("renders without the logo while it loads", async () => {
		stubFetch(() => createDeferred<FakeResponse>().promise);

		const { container, getSvg } = renderQrCode({ logoPath: LOGO_PATH });

		await flush();

		expect(getSvg()).not.toBeNull();
		expect(container.querySelector("image")).toBeNull();
	});

	it("fetches nothing and never calls onQrCodeRegeneratedWithLogo when logoInBase64 is set", async () => {
		const FETCH = stubFetch(() => okLogo());
		const { callbacks, container } = renderQrCode({ logoInBase64: LOGO_BASE64, logoPath: LOGO_PATH });

		await flush();
		await flush();

		expect(FETCH).not.toHaveBeenCalled();
		expect(container.querySelector("image")?.getAttribute("href")).toBe(LOGO_BASE64);
		expect(callbacks.onQrCodeRegeneratedWithLogo).not.toHaveBeenCalled();
		expect(detailsOf(callbacks.onQrCodeGenerated)).toEqual([ENCODING_H]);
	});

	it("changing logoPath aborts the previous fetch and ignores its late result", async () => {
		const RESPONSE_A = createDeferred<FakeResponse>();
		const RESPONSE_B = createDeferred<FakeResponse>();
		// The stub keeps resolving after abort, as a response already on its way would
		const FETCH = stubFetch((path) => (path === "/a.png" ? RESPONSE_A.promise : RESPONSE_B.promise), {
			shouldIgnoreAbort: true,
		});

		const { callbacks, container, rerender } = renderQrCode({ logoPath: "/a.png" });

		await flush();
		await rerender({ logoPath: "/b.png" });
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
		expect(callbacks.onQrCodeRegeneratedWithLogo).toHaveBeenCalledTimes(1);
	});

	it("a stale fetch resolving while the new one is pending calls nothing and renders no logo", async () => {
		const RESPONSE_A = createDeferred<FakeResponse>();

		stubFetch((path) => (path === "/a.png" ? RESPONSE_A.promise : createDeferred<FakeResponse>().promise), {
			shouldIgnoreAbort: true,
		});

		const { callbacks, container, rerender } = renderQrCode({ logoPath: "/a.png" });

		await flush();
		await rerender({ logoPath: "/b.png" });
		await flush();

		const COUNTS_BEFORE = callCounts(callbacks);

		RESPONSE_A.resolve(createLogoResponse({ body: ["AAA"] }));
		await flush();
		await flush();

		expect(container.querySelector("image")).toBeNull();
		expect(callCounts(callbacks)).toEqual(COUNTS_BEFORE);
		expect(COUNTS_BEFORE.onQrCodeRegeneratedWithLogo).toBe(0);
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

		const { callbacks, container, getSvg } = renderQrCode({ logoPath: LOGO_PATH });

		await vi.waitFor(() => expect(CONSOLE_ERROR).toHaveBeenCalled());
		await flush();

		expect(getSvg()).not.toBeNull();
		expect(container.querySelector("image")).toBeNull();
		expect(callbacks.onQrCodeRegeneratedWithLogo).not.toHaveBeenCalled();
	});
});

describe("QRCode shouldWaitForLogo", () => {
	it("renders nothing and calls nothing until the logo loads, then renders with it", async () => {
		const URLS = stubObjectUrls();
		const RESPONSE = createDeferred<FakeResponse>();

		stubFetch(() => RESPONSE.promise);

		const { callbacks, container, getSvg } = renderAsConsumer({
			logoPath: LOGO_PATH,
			shouldGenerateDownloadUrl: true,
			shouldWaitForLogo: true,
		});

		await flush();

		expect(getSvg()).toBeNull();
		CALLBACK_NAMES.forEach((name) => expect(callbacks[name]).not.toHaveBeenCalled());
		expect(URLS.created).toEqual([]);

		RESPONSE.resolve(createLogoResponse());

		await vi.waitFor(() => expect(getSvg()).not.toBeNull());
		await vi.waitFor(() => expect(callbacks.onDownloadUrlGenerated).toHaveBeenCalledTimes(1));

		expect(container.querySelector("image")?.getAttribute("href")).toBe(FETCHED_LOGO_DATA_URL);
		expect(detailsOf(callbacks.onQrCodeRegeneratedWithLogo)).toEqual([ENCODING_H]);
		expect(callbacks.onQrCodeGenerated).not.toHaveBeenCalled();
	});

	it("renders the loading snippet while it waits, and removes it once the logo loads", async () => {
		const RESPONSE = createDeferred<FakeResponse>();

		stubFetch(() => RESPONSE.promise);

		const { getSvg } = renderAsConsumer({ logoPath: LOGO_PATH, shouldWaitForLogo: true });

		await flush();

		expect(screen.getByTestId("loading").textContent).toBe("Loading the logo");
		expect(getSvg()).toBeNull();

		RESPONSE.resolve(createLogoResponse());
		await vi.waitFor(() => expect(getSvg()).not.toBeNull());

		expect(screen.queryByTestId("loading")).toBeNull();
	});

	it("removes the loading snippet when the fetch fails", async () => {
		vi.spyOn(console, "error").mockImplementation(() => undefined);
		stubFetch(() => Promise.resolve(createLogoResponse({ status: 404 })));

		const { getSvg } = renderAsConsumer({ logoPath: LOGO_PATH, shouldWaitForLogo: true });

		await vi.waitFor(() => expect(getSvg()).not.toBeNull());

		expect(screen.queryByTestId("loading")).toBeNull();
	});

	it("renders no loading snippet with logoInBase64", async () => {
		const FETCH = stubFetch(() => createDeferred<FakeResponse>().promise);
		const { getSvg } = renderAsConsumer({
			logoInBase64: LOGO_BASE64,
			logoPath: LOGO_PATH,
			shouldWaitForLogo: true,
		});

		await flush();

		expect(screen.queryByTestId("loading")).toBeNull();
		expect(getSvg()).not.toBeNull();
		expect(FETCH).not.toHaveBeenCalled();
	});

	it("becomes visible without the logo when the fetch fails (404)", async () => {
		vi.spyOn(console, "error").mockImplementation(() => undefined);
		stubFetch(() => Promise.resolve(createLogoResponse({ status: 404 })));

		const { callbacks, container, getSvg } = renderAsConsumer({ logoPath: LOGO_PATH, shouldWaitForLogo: true });

		await vi.waitFor(() => expect(getSvg()).not.toBeNull());

		expect(container.querySelector("image")).toBeNull();
		expect(callbacks.onQrCodeGenerated).toHaveBeenCalledTimes(1);
		expect(callbacks.onQrCodeRegeneratedWithLogo).not.toHaveBeenCalled();
	});

	it("hides again for each new logoPath: A (failed), then B, then A until A's new fetch settles", async () => {
		vi.spyOn(console, "error").mockImplementation(() => undefined);

		const PENDING: { path: string; response: ReturnType<typeof createDeferred<FakeResponse>> }[] = [];

		stubFetch((path) => {
			const RESPONSE = createDeferred<FakeResponse>();

			PENDING.push({ path, response: RESPONSE });

			return RESPONSE.promise;
		});

		const { container, getSvg, rerender } = renderQrCode({ logoPath: "/a.png", shouldWaitForLogo: true });

		await flush();
		expect(getSvg()).toBeNull();

		PENDING[0]?.response.resolve(createLogoResponse({ status: 404 }));
		await vi.waitFor(() => expect(getSvg()).not.toBeNull());

		await rerender({ logoPath: "/b.png" });
		await flush();
		expect(getSvg()).toBeNull();

		PENDING[1]?.response.resolve(createLogoResponse({ body: ["BBB"] }));
		await vi.waitFor(() =>
			expect(container.querySelector("image")?.getAttribute("href")).toBe(FETCHED_LOGO_B_DATA_URL),
		);

		await rerender({ logoPath: "/a.png" });
		await flush();

		expect(PENDING.map((entry) => entry.path)).toEqual(["/a.png", "/b.png", "/a.png"]);
		expect(getSvg()).toBeNull();

		PENDING[2]?.response.resolve(createLogoResponse({ status: 404 }));
		await vi.waitFor(() => expect(getSvg()).not.toBeNull());
		expect(container.querySelector("image")).toBeNull();
	});

	it("without shouldWaitForLogo the code renders at once", async () => {
		stubFetch(() => createDeferred<FakeResponse>().promise);

		const { callbacks, getSvg } = renderAsConsumer({ logoPath: LOGO_PATH });

		await flush();

		expect(getSvg()).not.toBeNull();
		expect(screen.queryByTestId("loading")).toBeNull();
		expect(callbacks.onQrCodeGenerated).toHaveBeenCalledTimes(1);
	});
});

describe("QRCode download URL", () => {
	it("generates nothing unless shouldGenerateDownloadUrl", async () => {
		const URLS = stubObjectUrls();
		const { callbacks, getDownloadUrl } = renderAsConsumer();

		await flush();

		expect(URLS.created).toEqual([]);
		expect(callbacks.onDownloadUrlGenerated).not.toHaveBeenCalled();
		expect(getDownloadUrl()).toBeUndefined();
	});

	it("leaves a consumer-provided downloadUrl untouched when shouldGenerateDownloadUrl is false", async () => {
		stubObjectUrls();

		const { getDownloadUrl } = renderAsConsumer({}, "https://example.com/mine.png");

		await flush();

		expect(getDownloadUrl()).toBe("https://example.com/mine.png");
	});

	it("calls onDownloadUrlGenerated with the URL of the fixed-size SVG", async () => {
		const URLS = stubObjectUrls();
		const { callbacks } = renderQrCode({ isResponsive: true, shouldGenerateDownloadUrl: true, size: 300 });

		await vi.waitFor(() => expect(callbacks.onDownloadUrlGenerated).toHaveBeenCalledTimes(1));

		const SVG_TEXT = await readBlobText(URLS.created[0]?.blob);

		expect(detailsOf(callbacks.onDownloadUrlGenerated)).toEqual([{ fileFormat: "svg", url: URLS.created[0]?.url }]);
		expect(URLS.created[0]?.blob.type).toBe("image/svg+xml");
		expect(SVG_TEXT).toContain('width="300"');
		expect(SVG_TEXT).toContain('height="300"');
	});

	it("updates the bound downloadUrl to the blob: URL it reports", async () => {
		const URLS = stubObjectUrls();
		const { callbacks, getDownloadUrl } = renderAsConsumer({ shouldGenerateDownloadUrl: true });

		await vi.waitFor(() => expect(callbacks.onDownloadUrlGenerated).toHaveBeenCalledTimes(1));
		await flush();

		expect(getDownloadUrl()).toBe(URLS.created[0]?.url);
		expect(getDownloadUrl()).toMatch(/^blob:/);
	});

	it("calls with a new URL for each new result, revokes the previous one, and updates the binding", async () => {
		const URLS = stubObjectUrls();
		const { callbacks, getDownloadUrl, getDownloadUrlWrites, setProps } = renderAsConsumer({
			shouldGenerateDownloadUrl: true,
		});

		await vi.waitFor(() => expect(callbacks.onDownloadUrlGenerated).toHaveBeenCalledTimes(1));

		const FIRST_URL = URLS.created[0]?.url;

		await setProps({ color: "#123456" });
		await vi.waitFor(() => expect(callbacks.onDownloadUrlGenerated).toHaveBeenCalledTimes(2));
		await flush();

		const SECOND_URL = (detailsOf(callbacks.onDownloadUrlGenerated)[1] as { url: string }).url;

		expect(SECOND_URL).not.toBe(FIRST_URL);
		expect(URLS.revoked).toContain(FIRST_URL);
		expect(URLS.getLiveUrls()).toEqual([SECOND_URL]);
		expect(getDownloadUrl()).toBe(SECOND_URL);
		// Straight from the first URL to the second, never through undefined
		expect(getDownloadUrlWrites()).toEqual([FIRST_URL, SECOND_URL]);
	});

	it("a format change calls with the new format and revokes the old URL", async () => {
		const URLS = stubObjectUrls();

		stubCanvas();
		useImages("load");

		const { callbacks, rerender } = renderQrCode({ shouldGenerateDownloadUrl: true });

		await vi.waitFor(() => expect(callbacks.onDownloadUrlGenerated).toHaveBeenCalledTimes(1));

		const SVG_URL = URLS.created[0]?.url;

		await rerender({ downloadUrlFileFormat: "png" });
		await vi.waitFor(() => expect(callbacks.onDownloadUrlGenerated).toHaveBeenCalledTimes(2));

		const PNG_DETAIL = detailsOf(callbacks.onDownloadUrlGenerated)[1] as { fileFormat: string; url: string };

		expect(PNG_DETAIL.fileFormat).toBe("png");
		expect(URLS.created.find((entry) => entry.url === PNG_DETAIL.url)?.blob.type).toBe("image/png");
		expect(URLS.revoked).toContain(SVG_URL);
		expect(URLS.getLiveUrls()).toEqual([PNG_DETAIL.url]);
		expect(callbacks.onQrCodeGenerated).toHaveBeenCalledTimes(1);
	});

	it("destroying the component revokes the current URL", async () => {
		const URLS = stubObjectUrls();
		const { callbacks, unmount } = renderQrCode({ shouldGenerateDownloadUrl: true });

		await vi.waitFor(() => expect(callbacks.onDownloadUrlGenerated).toHaveBeenCalledTimes(1));
		unmount();

		expect(URLS.created).toHaveLength(1);
		expect(URLS.getLiveUrls()).toEqual([]);
	});

	it("unmounting the child revokes its URL but leaves the parent's bound downloadUrl unchanged", async () => {
		const URLS = stubObjectUrls();
		const { callbacks, getDownloadUrl, getDownloadUrlWrites, setQrCodeShown } = renderAsConsumer({
			shouldGenerateDownloadUrl: true,
		});

		await vi.waitFor(() => expect(callbacks.onDownloadUrlGenerated).toHaveBeenCalledTimes(1));
		await flush();

		const ISSUED_URL = URLS.created[0]?.url;

		expect(getDownloadUrl()).toBe(ISSUED_URL);

		await setQrCodeShown(false);
		await flush();

		expect(URLS.getLiveUrls()).toEqual([]);
		expect(getDownloadUrl()).toBe(ISSUED_URL);
		expect(getDownloadUrlWrites()).toEqual([ISSUED_URL]);
		expect(callbacks.onDownloadUrlGenerationFailed).not.toHaveBeenCalled();
	});

	it("unmounting right after render calls nothing afterwards and leaves no live URL or running fetch", async () => {
		const URLS = stubObjectUrls();
		const FETCH = stubFetch(() => okLogo());
		const { callbacks, unmount } = renderQrCode({ logoPath: LOGO_PATH, shouldGenerateDownloadUrl: true });

		unmount();

		const COUNTS_AT_UNMOUNT = callCounts(callbacks);

		await flush();
		await flush();

		expect(callCounts(callbacks)).toEqual(COUNTS_AT_UNMOUNT);
		expect(callbacks.onQrCodeRegeneratedWithLogo).not.toHaveBeenCalled();
		expect(URLS.getLiveUrls()).toEqual([]);
		FETCH.mock.calls.forEach((_, index) => expect(signalOfCall(FETCH, index)?.aborted).toBe(true));
	});

	it("a newer conversion aborts the in-flight one; only the newest URL is reported and stays alive", async () => {
		const URLS = stubObjectUrls();
		const IMAGES = useImages("manual");

		stubCanvas();

		const { callbacks, rerender } = renderQrCode({ downloadUrlFileFormat: "png", shouldGenerateDownloadUrl: true });

		await vi.waitFor(() => expect(IMAGES.pending.length).toBeGreaterThan(0));
		await rerender({ data: "HELLO AGAIN" });
		await flush();
		// Settles the superseded conversion's image too, as a browser that already finished loading it would
		IMAGES.settleAll("load");

		await vi.waitFor(() => expect(callbacks.onDownloadUrlGenerated).toHaveBeenCalled());
		IMAGES.settleAll("load");
		await flush();
		await flush();

		const DETAILS = detailsOf(callbacks.onDownloadUrlGenerated) as { url: string }[];

		expect(DETAILS).toHaveLength(1);
		expect(URLS.getLiveUrls()).toEqual([DETAILS[0]?.url]);
		expect(callbacks.onDownloadUrlGenerationFailed).not.toHaveBeenCalled();
	});

	it("a conversion that completes after a newer one started is revoked, not reported", async () => {
		let startNewerConversion: () => void = () => undefined;
		const URLS = stubObjectUrls((entry) => {
			if (entry.blob.type !== "image/png") return;

			// The first raster URL exists: start a newer conversion before the component handles this one
			startNewerConversion();
			startNewerConversion = () => undefined;
		});

		stubCanvas();
		useImages("load");

		const { callbacks, rerender } = renderQrCode({ downloadUrlFileFormat: "png", shouldGenerateDownloadUrl: true });

		startNewerConversion = () => void rerender({ color: "#123456" });

		await vi.waitFor(() => expect(callbacks.onDownloadUrlGenerated).toHaveBeenCalledTimes(1));
		await flush();
		await flush();

		const RASTER_URLS = URLS.created.filter((entry) => entry.blob.type === "image/png").map((entry) => entry.url);

		expect(RASTER_URLS).toHaveLength(2);
		expect(detailsOf(callbacks.onDownloadUrlGenerated)).toEqual([{ fileFormat: "png", url: RASTER_URLS[1] }]);
		expect(URLS.getLiveUrls()).toEqual([RASTER_URLS[1]]);
	});

	it("a conversion still running at destroy leaves no live URL and calls nothing", async () => {
		const URLS = stubObjectUrls();
		const IMAGES = useImages("manual");

		stubCanvas();

		const { callbacks, unmount } = renderQrCode({ downloadUrlFileFormat: "png", shouldGenerateDownloadUrl: true });

		await vi.waitFor(() => expect(IMAGES.pending.length).toBeGreaterThan(0));
		unmount();
		IMAGES.settleAll("load");
		await flush();
		await flush();

		expect(URLS.getLiveUrls()).toEqual([]);
		expect(callbacks.onDownloadUrlGenerated).not.toHaveBeenCalled();
		expect(callbacks.onDownloadUrlGenerationFailed).not.toHaveBeenCalled();
	});

	it("a conversion failure calls onDownloadUrlGenerationFailed with a message", async () => {
		vi.spyOn(console, "error").mockImplementation(() => undefined);
		stubObjectUrls();
		stubCanvas({ hasNullContext: true });
		useImages("load");

		const { callbacks, getSvg } = renderQrCode({ downloadUrlFileFormat: "png", shouldGenerateDownloadUrl: true });

		await vi.waitFor(() => expect(callbacks.onDownloadUrlGenerationFailed).toHaveBeenCalledTimes(1));

		expect(String(detailsOf(callbacks.onDownloadUrlGenerationFailed)[0]).length).toBeGreaterThan(0);
		expect(callbacks.onDownloadUrlGenerated).not.toHaveBeenCalled();
		expect(getSvg()).not.toBeNull();
	});

	it("isResponsive still sizes raster output from width and height", async () => {
		stubObjectUrls();

		const CANVAS = stubCanvas();

		useImages("load");

		const { callbacks } = renderQrCode({
			downloadUrlFileFormat: "png",
			height: 200,
			isResponsive: true,
			shouldGenerateDownloadUrl: true,
			width: 300,
		});

		await vi.waitFor(() => expect(callbacks.onDownloadUrlGenerated).toHaveBeenCalledTimes(1));

		expect(CANVAS.canvasSizesAtDraw).toEqual([{ height: 200, width: 300 }]);
	});

	it("a generation failure after an issued URL revokes it, resets the binding, and reports why", async () => {
		const URLS = stubObjectUrls();
		const { callbacks, getDownloadUrl, getDownloadUrlWrites, setProps } = renderAsConsumer({
			shouldGenerateDownloadUrl: true,
		});

		await vi.waitFor(() => expect(callbacks.onDownloadUrlGenerated).toHaveBeenCalledTimes(1));

		await setProps({ data: "" });
		await vi.waitFor(() => expect(callbacks.onDownloadUrlGenerationFailed).toHaveBeenCalledTimes(1));
		await flush();

		const GENERATION_MESSAGE = String(detailsOf(callbacks.onQrCodeGenerationFailed)[0]);

		expect(URLS.created).toHaveLength(1);
		expect(URLS.getLiveUrls()).toEqual([]);
		expect(getDownloadUrl()).toBeUndefined();
		expect(getDownloadUrlWrites()).toEqual([URLS.created[0]?.url, undefined]);
		expect(String(detailsOf(callbacks.onDownloadUrlGenerationFailed)[0]).startsWith(REVOKED_AFTER_FAILURE_PREFIX)).toBe(
			true,
		);
		expect(String(detailsOf(callbacks.onDownloadUrlGenerationFailed)[0])).toContain(GENERATION_MESSAGE);
	});

	it("a generation failure with no issued URL reports no download failure", async () => {
		stubObjectUrls();

		const { callbacks } = renderQrCode({ data: "", shouldGenerateDownloadUrl: true });

		await flush();

		expect(callbacks.onQrCodeGenerationFailed).toHaveBeenCalledTimes(1);
		expect(callbacks.onDownloadUrlGenerationFailed).not.toHaveBeenCalled();
	});

	it("turning shouldGenerateDownloadUrl off revokes the URL and resets the binding silently; on again issues a new URL", async () => {
		const URLS = stubObjectUrls();
		const { callbacks, getDownloadUrl, setProps } = renderAsConsumer({ shouldGenerateDownloadUrl: true });

		await vi.waitFor(() => expect(callbacks.onDownloadUrlGenerated).toHaveBeenCalledTimes(1));

		const FIRST_URL = URLS.created[0]?.url;

		await setProps({ shouldGenerateDownloadUrl: false });
		await flush();

		expect(URLS.revoked).toContain(FIRST_URL);
		expect(URLS.getLiveUrls()).toEqual([]);
		expect(getDownloadUrl()).toBeUndefined();
		expect(callbacks.onDownloadUrlGenerated).toHaveBeenCalledTimes(1);
		expect(callbacks.onDownloadUrlGenerationFailed).not.toHaveBeenCalled();

		await setProps({ shouldGenerateDownloadUrl: true });
		await vi.waitFor(() => expect(callbacks.onDownloadUrlGenerated).toHaveBeenCalledTimes(2));
		await flush();

		const SECOND_URL = (detailsOf(callbacks.onDownloadUrlGenerated)[1] as { url: string }).url;

		expect(SECOND_URL).not.toBe(FIRST_URL);
		expect(URLS.getLiveUrls()).toEqual([SECOND_URL]);
		expect(getDownloadUrl()).toBe(SECOND_URL);
	});

	it("turning shouldGenerateDownloadUrl off aborts a pending conversion", async () => {
		const URLS = stubObjectUrls();
		const IMAGES = useImages("manual");

		stubCanvas();

		const { callbacks, getDownloadUrl, setProps } = renderAsConsumer({
			downloadUrlFileFormat: "png",
			shouldGenerateDownloadUrl: true,
		});

		await vi.waitFor(() => expect(IMAGES.pending.length).toBeGreaterThan(0));
		await setProps({ shouldGenerateDownloadUrl: false });
		IMAGES.settleAll("load");
		await flush();
		await flush();

		expect(URLS.getLiveUrls()).toEqual([]);
		expect(getDownloadUrl()).toBeUndefined();
		expect(callbacks.onDownloadUrlGenerated).not.toHaveBeenCalled();
		expect(callbacks.onDownloadUrlGenerationFailed).not.toHaveBeenCalled();
	});
});

describe("QRCode bound downloadUrl", () => {
	it("binding an undefined variable mounts the code and writes nothing", async () => {
		stubObjectUrls();

		const { callbacks, getDownloadUrl, getDownloadUrlWrites, getSvg } = renderAsConsumer();

		await flush();

		expect(getSvg()).not.toBeNull();
		expect(callbacks.onQrCodeGenerated).toHaveBeenCalledTimes(1);
		expect(getDownloadUrl()).toBeUndefined();
		expect(getDownloadUrlWrites()).toEqual([]);
	});

	it("stays undefined while the first URL is pending, then becomes the issued blob: URL reported with its format", async () => {
		const URLS = stubObjectUrls();
		const IMAGES = useImages("manual");

		stubCanvas();

		const { callbacks, getDownloadUrl, getDownloadUrlWrites } = renderAsConsumer({
			downloadUrlFileFormat: "png",
			shouldGenerateDownloadUrl: true,
		});

		await vi.waitFor(() => expect(IMAGES.pending.length).toBeGreaterThan(0));
		await flush();

		expect(getDownloadUrl()).toBeUndefined();
		expect(getDownloadUrlWrites()).toEqual([]);

		IMAGES.settleAll("load");
		await vi.waitFor(() => expect(callbacks.onDownloadUrlGenerated).toHaveBeenCalledTimes(1));
		await flush();

		const ISSUED_URL = URLS.getLiveUrls()[0];

		expect(URLS.getLiveUrls()).toHaveLength(1);
		expect(ISSUED_URL).toMatch(/^blob:/);
		expect(detailsOf(callbacks.onDownloadUrlGenerated)).toEqual([{ fileFormat: "png", url: ISSUED_URL }]);
		expect(getDownloadUrl()).toBe(ISSUED_URL);
		expect(getDownloadUrlWrites()).toEqual([ISSUED_URL]);
	});

	it("a format change goes straight from the previous URL to the new one, revoking the previous one", async () => {
		const URLS = stubObjectUrls();

		stubCanvas();
		useImages("load");

		const { callbacks, getDownloadUrl, getDownloadUrlWrites, setProps } = renderAsConsumer({
			shouldGenerateDownloadUrl: true,
		});

		await vi.waitFor(() => expect(callbacks.onDownloadUrlGenerated).toHaveBeenCalledTimes(1));

		const SVG_URL = URLS.created[0]?.url;

		await setProps({ downloadUrlFileFormat: "png" });
		await vi.waitFor(() => expect(callbacks.onDownloadUrlGenerated).toHaveBeenCalledTimes(2));
		await flush();

		const PNG_URL = (detailsOf(callbacks.onDownloadUrlGenerated)[1] as { url: string }).url;

		expect(URLS.revoked).toContain(SVG_URL);
		expect(getDownloadUrl()).toBe(PNG_URL);
		expect(getDownloadUrlWrites()).toEqual([SVG_URL, PNG_URL]);
	});

	it("a generation failure before any URL was issued leaves it undefined and reports only the generation failure", async () => {
		stubObjectUrls();

		const { callbacks, getDownloadUrl, getDownloadUrlWrites } = renderAsConsumer({
			data: "",
			shouldGenerateDownloadUrl: true,
		});

		await flush();

		expect(getDownloadUrl()).toBeUndefined();
		expect(getDownloadUrlWrites()).toEqual([]);
		expect(callbacks.onQrCodeGenerationFailed).toHaveBeenCalledTimes(1);
		expect(callbacks.onDownloadUrlGenerationFailed).not.toHaveBeenCalled();
	});

	it("a consumer value stays as passed after a generation failure when no URL was issued", async () => {
		const URLS = stubObjectUrls();
		const { callbacks, getDownloadUrl, getDownloadUrlWrites, setProps } = renderAsConsumer({}, "blob:x");

		await flush();
		await setProps({ data: "" });
		await flush();

		expect(callbacks.onQrCodeGenerationFailed).toHaveBeenCalledTimes(1);
		expect(callbacks.onDownloadUrlGenerationFailed).not.toHaveBeenCalled();
		expect(URLS.revoked).toEqual([]);
		expect(getDownloadUrl()).toBe("blob:x");
		expect(getDownloadUrlWrites()).toEqual([]);
	});

	it("a consumer value stays as passed when generation is on but failing, and after turning it off", async () => {
		const URLS = stubObjectUrls();
		const { callbacks, getDownloadUrl, getDownloadUrlWrites, setProps } = renderAsConsumer(
			{ data: "", shouldGenerateDownloadUrl: true },
			"blob:x",
		);

		await flush();

		expect(callbacks.onQrCodeGenerationFailed).toHaveBeenCalledTimes(1);
		expect(getDownloadUrl()).toBe("blob:x");

		await setProps({ shouldGenerateDownloadUrl: false });
		await flush();

		expect(URLS.created).toEqual([]);
		expect(URLS.revoked).toEqual([]);
		expect(getDownloadUrl()).toBe("blob:x");
		expect(getDownloadUrlWrites()).toEqual([]);
	});

	it("a consumer value stays as passed when generation turns off before the first URL was issued", async () => {
		const URLS = stubObjectUrls();
		const IMAGES = useImages("manual");

		stubCanvas();

		const { callbacks, getDownloadUrl, getDownloadUrlWrites, setProps } = renderAsConsumer(
			{ downloadUrlFileFormat: "png", shouldGenerateDownloadUrl: true },
			"blob:x",
		);

		await vi.waitFor(() => expect(IMAGES.pending.length).toBeGreaterThan(0));
		await setProps({ shouldGenerateDownloadUrl: false });
		IMAGES.settleAll("load");
		await flush();
		await flush();

		expect(callbacks.onDownloadUrlGenerated).not.toHaveBeenCalled();
		expect(URLS.getLiveUrls()).toEqual([]);
		expect(getDownloadUrl()).toBe("blob:x");
		expect(getDownloadUrlWrites()).toEqual([]);
	});

	it("turning generation off after an issued URL writes undefined once and calls nothing", async () => {
		const URLS = stubObjectUrls();
		const { callbacks, getDownloadUrl, getDownloadUrlWrites, setProps } = renderAsConsumer(
			{ shouldGenerateDownloadUrl: true },
			"blob:x",
		);

		await vi.waitFor(() => expect(callbacks.onDownloadUrlGenerated).toHaveBeenCalledTimes(1));

		const ISSUED_URL = URLS.created[0]?.url;

		await setProps({ shouldGenerateDownloadUrl: false });
		await flush();

		expect(URLS.revoked).toEqual([ISSUED_URL]);
		expect(getDownloadUrl()).toBeUndefined();
		expect(getDownloadUrlWrites()).toEqual([ISSUED_URL, undefined]);
		expect(callbacks.onDownloadUrlGenerated).toHaveBeenCalledTimes(1);
		expect(callbacks.onDownloadUrlGenerationFailed).not.toHaveBeenCalled();
	});
});

describe("QRCode warnings", () => {
	function warnings(spy: { mock: { calls: unknown[][] } }): string[] {
		return spy.mock.calls.map((call: unknown[]) => call.map(String).join(" "));
	}

	it("warns, prefixed QRCode:, only when the warning list changes", async () => {
		const CONSOLE_WARN = vi.spyOn(console, "warn").mockImplementation(() => undefined);
		const { rerender } = renderQrCode({ anchorsOuterShape: "circle" });

		await flush();

		expect(warnings(CONSOLE_WARN)).toHaveLength(1);
		expect(warnings(CONSOLE_WARN)[0]).toMatch(/^QRCode:/);
		expect(warnings(CONSOLE_WARN)[0]).toContain('anchorsOuterShape "circle"');

		// Same warning list
		await rerender({ size: 300 });
		await flush();

		expect(warnings(CONSOLE_WARN)).toHaveLength(1);

		// Empty list, then the warning again
		await rerender({ anchorsInnerShape: "circle" });
		await flush();
		await rerender({ anchorsInnerShape: "square" });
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
