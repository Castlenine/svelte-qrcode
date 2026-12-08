import type { BuildProps, BuildResult, BuildSuccess } from "./build.js";
import type { Gradient } from "./types.js";

import { describe, expect, it } from "vitest";

import {
	V3_BASE64_LOGO_SVG,
	V3_GRADIENT_SHAPES_SVG,
	V3_ID_AND_TITLE_SVG,
	V3_PLAIN_SVG,
	V3_RESPONSIVE_DOWNLOAD_SVG,
	V3_RESPONSIVE_SVG,
} from "#test-helpers/v3-golden-svgs.js";
import { parseSvg } from "#test-helpers/render-svg.js";

import { DEFAULT_QR_CODE_PROPS } from "./defaults.js";
import { buildQrCode } from "./build.js";

// ─── Fixtures ─────────────────────────────────────────────────────────────────

const CIRCLE_FRAME_WARNING =
	'anchorsOuterShape "circle" only scans reliably with anchorsInnerShape "circle": the QR code may not scan. Use anchorsInnerShape "circle" or another anchorsOuterShape.';

const LOGO_DATA_URL = "data:image/png;base64,TE9HTw==";
const FETCHED_LOGO_DATA_URL = "data:image/png;base64,RkVUQ0hFRA==";

const LINEAR_GRADIENT: Gradient = {
	colorStops: [
		{ color: "#000000", offsetInPercent: 0 },
		{ color: "#ff0000", offsetInPercent: 100 },
	],
	type: "linear",
};

const RADIAL_GRADIENT: Gradient = {
	colorStops: [
		{ color: "#00ff00", offsetInPercent: 0 },
		{ color: "#0000ff", offsetInPercent: 100 },
	],
	type: "radial",
};

const ANCHOR_POSITIONS = ["top-left", "top-right", "bottom-left"] as const;

// ─── Helpers ──────────────────────────────────────────────────────────────────

function buildResult(overrides: Partial<BuildProps>, fetchedLogoDataUrl = ""): BuildResult {
	return buildQrCode(
		{ ...DEFAULT_QR_CODE_PROPS, data: "https://example.com", id: undefined, title: undefined, ...overrides },
		fetchedLogoDataUrl,
	);
}

function build(overrides: Partial<BuildProps>, fetchedLogoDataUrl = ""): BuildSuccess {
	const RESULT = buildResult(overrides, fetchedLogoDataUrl);

	if (!RESULT.isSuccess) throw new Error(`buildQrCode failed: ${RESULT.errorMessage}`);

	return RESULT;
}

function failureMessage(overrides: Partial<BuildProps>): string {
	const RESULT = buildResult(overrides);

	if (RESULT.isSuccess) throw new Error("buildQrCode unexpectedly succeeded");

	return RESULT.errorMessage;
}

function rootOf(svg: string): Element {
	return parseSvg(svg).documentElement;
}

function fillOf(svg: string, selector: string): string | null {
	return parseSvg(svg).querySelector(selector)?.getAttribute("fill") ?? null;
}

function anchorFill(svg: string, position: (typeof ANCHOR_POSITIONS)[number], layer: "inner" | "outer"): string | null {
	return fillOf(svg, `[data-position="${position}"] .svelte-qrcode-anchor-${layer}`);
}

/** `url(#id)` reference to the gradient whose first stop has `firstStopColor`. */
function gradientReference(svg: string, firstStopColor: string): string {
	const GRADIENT = [...parseSvg(svg).querySelectorAll("linearGradient, radialGradient")].find(
		(element) => element.querySelector("stop")?.getAttribute("stop-color") === firstStopColor,
	);

	if (GRADIENT == null) throw new Error(`no gradient starting with ${firstStopColor}`);

	return `url(#${GRADIENT.getAttribute("id") ?? ""})`;
}

// ─── Tests ────────────────────────────────────────────────────────────────────

describe("buildQrCode anchor shape warnings", () => {
	it('shape "circle" alone (circle frame and circle core): no anchor warning', () => {
		expect(build({ shape: "circle" }).warnings).not.toContain(CIRCLE_FRAME_WARNING);
	});

	it('shape "circle" with anchorsInnerShape "square": the circle-frame warning, once', () => {
		const WARNINGS = build({ anchorsInnerShape: "square", shape: "circle" }).warnings;

		expect(WARNINGS.filter((warning) => warning === CIRCLE_FRAME_WARNING)).toHaveLength(1);
	});

	it('anchorsOuterShape "circle" with the default shape (square core): the circle-frame warning', () => {
		expect(build({ anchorsOuterShape: "circle" }).warnings).toEqual([CIRCLE_FRAME_WARNING]);
	});

	it('anchorsOuterShape "circle" with anchorsInnerShape "circle": no warning', () => {
		expect(build({ anchorsInnerShape: "circle", anchorsOuterShape: "circle" }).warnings).toEqual([]);
	});

	it('anchorsInnerShape "circle" under shape "circle" with another frame: no warning', () => {
		expect(build({ anchorsOuterShape: "rounded", shape: "circle" }).warnings).toEqual([]);
	});
});

describe("buildQrCode encoding result", () => {
	it.each([
		{ data: "12345", mode: "numeric" },
		{ data: "HELLO WORLD", mode: "alphanumeric" },
		{ data: "hello", mode: "byte" },
	] as const)("reports mode $mode and version 1 for $data", ({ data, mode }) => {
		const RESULT = build({ data });

		expect(RESULT.mode).toBe(mode);
		expect(RESULT.version).toBe(1);
	});

	it("reports the forced version of typeNumber", () => {
		expect(build({ typeNumber: 5 }).version).toBe(5);
	});
});

describe("buildQrCode attributes and content", () => {
	it("svg is the root tag with the escaped attributes, wrapping content", () => {
		const RESULT = build({ id: "pay", title: `A & "B"`, width: 320 });
		const ESCAPED_ATTRIBUTES = Object.entries(RESULT.attributes)
			.map(([name, value]) => ` ${name}="${String(value).replaceAll("&", "&amp;").replaceAll('"', "&quot;")}"`)
			.join("");

		expect(RESULT.svg).toBe(`<svg${ESCAPED_ATTRIBUTES}>${RESULT.content}</svg>`);
	});

	it("attributes carry the props as plain values", () => {
		const { attributes } = build({ height: 180, id: "pay", title: `A & "B"`, width: 320 });

		expect(attributes).toMatchObject({
			"aria-label": `A & "B"`,
			height: "180",
			id: "pay",
			role: "img",
			version: "1.1",
			width: "320",
			xmlns: "http://www.w3.org/2000/svg",
		});
	});

	it("attributes match the root of svg", () => {
		const RESULT = build({ id: "pay", size: 200, title: "Pay me" });
		const ROOT = rootOf(RESULT.svg);

		expect(Object.fromEntries([...ROOT.attributes].map((attribute) => [attribute.name, attribute.value]))).toEqual(
			RESULT.attributes,
		);
	});

	it("a responsive code has no width or height attribute, while its downloadSvg keeps them", () => {
		const RESULT = build({ isResponsive: true, shouldGenerateDownloadUrl: true, size: 300 });

		expect(RESULT.attributes).not.toHaveProperty("width");
		expect(RESULT.attributes).not.toHaveProperty("height");
		expect(rootOf(String(RESULT.downloadSvg)).getAttribute("width")).toBe("300");
	});

	it("content holds the title, the logo, and no root tag", () => {
		const { content } = build({ logoInBase64: LOGO_DATA_URL, title: "Pay me" });

		expect(content.startsWith("<title>Pay me</title>")).toBe(true);
		expect(content).toContain(LOGO_DATA_URL);
		expect(content).not.toMatch(/<svg[\s>]/);
		expect(content).not.toContain("</svg>");
	});

	it("a failure carries only isSuccess and errorMessage", () => {
		const RESULT = buildResult({ data: "" });

		expect(Object.keys(RESULT).toSorted()).toEqual(["errorMessage", "isSuccess"]);
		expect(RESULT.isSuccess).toBe(false);
	});
});

describe("buildQrCode error correction level", () => {
	it('defaults to "M" without a logo', () => {
		expect(build({}).errorCorrectionLevel).toBe("M");
	});

	it('uses "H" when logoInBase64 is set', () => {
		expect(build({ logoInBase64: LOGO_DATA_URL }).errorCorrectionLevel).toBe("H");
	});

	it('uses "H" when logoPath is set, before the logo is loaded', () => {
		expect(build({ logoPath: "/logo.png" }, "").errorCorrectionLevel).toBe("H");
	});

	it('uses "H" when logoPath is set and the logo is loaded', () => {
		expect(build({ logoPath: "/logo.png" }, FETCHED_LOGO_DATA_URL).errorCorrectionLevel).toBe("H");
	});

	it("keeps an explicit level over the logo default", () => {
		expect(build({ errorCorrectionLevel: "L", logoInBase64: LOGO_DATA_URL }).errorCorrectionLevel).toBe("L");
	});

	it("keeps an explicit level without a logo", () => {
		expect(build({ errorCorrectionLevel: "Q" }).errorCorrectionLevel).toBe("Q");
	});
});

describe("buildQrCode size fallbacks", () => {
	it("width and height fall back to size", () => {
		const RESULT = build({ size: 100 });
		const ROOT = rootOf(RESULT.svg);

		expect([RESULT.width, RESULT.height]).toEqual([100, 100]);
		expect([ROOT.getAttribute("width"), ROOT.getAttribute("height")]).toEqual(["100", "100"]);
	});

	it("width alone overrides size for the width only", () => {
		const RESULT = build({ size: 100, width: 300 });

		expect([RESULT.width, RESULT.height]).toEqual([300, 100]);
		expect(rootOf(RESULT.svg).getAttribute("viewBox")).toBe("0 0 300 100");
	});

	it("height alone overrides size for the height only", () => {
		const RESULT = build({ height: 200, size: 100 });

		expect([RESULT.width, RESULT.height]).toEqual([100, 200]);
	});

	it("logoWidth and logoHeight fall back to logoSize", () => {
		function logoBox(overrides: Partial<BuildProps>): (string | null)[] {
			const IMAGE = parseSvg(build({ logoInBase64: LOGO_DATA_URL, ...overrides }).svg).querySelector("image");

			return [IMAGE?.getAttribute("width") ?? null, IMAGE?.getAttribute("height") ?? null];
		}

		const SMALL = logoBox({ logoSize: 10 });
		const LARGE = logoBox({ logoSize: 20 });

		expect(SMALL).not.toEqual(LARGE);
		expect(logoBox({ logoSize: 20, logoWidth: 10 })).toEqual([SMALL[0], LARGE[1]]);
		expect(logoBox({ logoHeight: 10, logoSize: 20 })).toEqual([LARGE[0], SMALL[1]]);
	});

	it("accepts padding 0", () => {
		expect(buildResult({ padding: 0 }).isSuccess).toBe(true);
	});
});

describe("buildQrCode shape fallbacks", () => {
	function layerPath(overrides: Partial<BuildProps>, selector: string): string | null {
		return parseSvg(build(overrides).svg).querySelector(selector)?.getAttribute("d") ?? null;
	}

	const MODULE = ".svelte-qrcode-module";
	const OUTER = '[data-position="top-left"] .svelte-qrcode-anchor-outer';
	const INNER = '[data-position="top-left"] .svelte-qrcode-anchor-inner';

	it("every layer shape falls back to shape", () => {
		expect(layerPath({ shape: "leaf" }, MODULE)).toBe(layerPath({ modulesShape: "leaf" }, MODULE));
		expect(layerPath({ shape: "leaf" }, OUTER)).toBe(layerPath({ anchorsOuterShape: "leaf" }, OUTER));
		expect(layerPath({ shape: "leaf" }, INNER)).toBe(layerPath({ anchorsInnerShape: "leaf" }, INNER));
		expect(layerPath({ shape: "leaf" }, MODULE)).not.toBe(layerPath({}, MODULE));
	});

	it("an explicit layer shape beats shape", () => {
		expect(layerPath({ modulesShape: "square", shape: "leaf" }, MODULE)).toBe(layerPath({}, MODULE));
		expect(layerPath({ anchorsOuterShape: "square", shape: "leaf" }, OUTER)).toBe(layerPath({}, OUTER));
		expect(layerPath({ anchorsInnerShape: "square", shape: "leaf" }, INNER)).toBe(layerPath({}, INNER));
	});

	it("an unknown shape fails with a message listing the valid names", () => {
		// @ts-expect-error - testing an unknown shape from an untyped consumer
		const MESSAGE = failureMessage({ shape: "triangle" });

		expect(MESSAGE).toContain("triangle");
		["square", "rounded", "extra-rounded", "circle", "leaf"].forEach((name) => expect(MESSAGE).toContain(name));
		// Only names valid for `shape`: layer-only shapes would fail the same way
		["small-square", "star", "squircle", "clover"].forEach((name) => expect(MESSAGE).not.toContain(name));
	});
});

describe("buildQrCode colors", () => {
	it("defaults to black on white", () => {
		const SVG = build({}).svg;

		expect(fillOf(SVG, ".svelte-qrcode-background")).toBe("#ffffff");
		expect(fillOf(SVG, ".svelte-qrcode-module")).toBe("#000000");
		ANCHOR_POSITIONS.forEach((position) => {
			expect(anchorFill(SVG, position, "outer")).toBe("#000000");
			expect(anchorFill(SVG, position, "inner")).toBe("#000000");
		});
	});

	it("color paints the modules and every anchor layer; backgroundColor the background", () => {
		const SVG = build({ backgroundColor: "#eeeeee", color: "#111111" }).svg;

		expect(fillOf(SVG, ".svelte-qrcode-background")).toBe("#eeeeee");
		expect(fillOf(SVG, ".svelte-qrcode-module")).toBe("#111111");
		ANCHOR_POSITIONS.forEach((position) => {
			expect(anchorFill(SVG, position, "outer")).toBe("#111111");
			expect(anchorFill(SVG, position, "inner")).toBe("#111111");
		});
	});

	// README: the anchor colors default to `gradient`, otherwise to `modulesColor` (the foreground)
	it("modulesColor beats color for the modules and the anchors that have no color of their own", () => {
		const SVG = build({ color: "#111111", modulesColor: "#222222" }).svg;

		expect(fillOf(SVG, ".svelte-qrcode-module")).toBe("#222222");
		expect(anchorFill(SVG, "top-left", "outer")).toBe("#222222");
		expect(anchorFill(SVG, "top-left", "inner")).toBe("#222222");
	});

	it("an explicit anchor color beats modulesColor", () => {
		const SVG = build({ anchorsOuterColor: "#333333", modulesColor: "#222222" }).svg;

		expect(anchorFill(SVG, "top-left", "outer")).toBe("#333333");
		expect(fillOf(SVG, ".svelte-qrcode-module")).toBe("#222222");
	});

	it("anchorsOuterColor paints every frame and, without an inner color, every core", () => {
		const SVG = build({ anchorsOuterColor: "#333333", color: "#111111" }).svg;

		ANCHOR_POSITIONS.forEach((position) => {
			expect(anchorFill(SVG, position, "outer")).toBe("#333333");
			expect(anchorFill(SVG, position, "inner")).toBe("#333333");
		});

		expect(fillOf(SVG, ".svelte-qrcode-module")).toBe("#111111");
	});

	it("anchorsInnerColor paints every core only", () => {
		const SVG = build({ anchorsInnerColor: "#444444", anchorsOuterColor: "#333333", color: "#111111" }).svg;

		ANCHOR_POSITIONS.forEach((position) => {
			expect(anchorFill(SVG, position, "outer")).toBe("#333333");
			expect(anchorFill(SVG, position, "inner")).toBe("#444444");
		});
	});

	it("a per-eye outer color affects only that eye, frame and core", () => {
		const SVG = build({ anchorsColors: { topLeft: { outer: "#666666" } }, color: "#111111" }).svg;

		expect(anchorFill(SVG, "top-left", "outer")).toBe("#666666");
		expect(anchorFill(SVG, "top-left", "inner")).toBe("#666666");
		expect(anchorFill(SVG, "top-right", "outer")).toBe("#111111");
		expect(anchorFill(SVG, "top-right", "inner")).toBe("#111111");
		expect(anchorFill(SVG, "bottom-left", "outer")).toBe("#111111");
	});

	it("a per-eye inner color beats anchorsInnerColor, and a per-eye outer color beats anchorsOuterColor", () => {
		const SVG = build({
			anchorsColors: { bottomLeft: { inner: "#777777" }, topRight: { outer: "#888888" } },
			anchorsInnerColor: "#444444",
			anchorsOuterColor: "#333333",
		}).svg;

		expect(anchorFill(SVG, "bottom-left", "inner")).toBe("#777777");
		expect(anchorFill(SVG, "bottom-left", "outer")).toBe("#333333");
		expect(anchorFill(SVG, "top-right", "outer")).toBe("#888888");
		expect(anchorFill(SVG, "top-right", "inner")).toBe("#444444");
	});

	it("a per-eye outer color beats anchorsOuterColor for that eye's core when no inner color is set", () => {
		const SVG = build({ anchorsColors: { topRight: { outer: "#888888" } }, anchorsOuterColor: "#333333" }).svg;

		expect(anchorFill(SVG, "top-right", "inner")).toBe("#888888");
		expect(anchorFill(SVG, "top-left", "inner")).toBe("#333333");
	});

	it("gradient paints the modules and the anchors, even over modulesColor", () => {
		const SVG = build({ gradient: LINEAR_GRADIENT, modulesColor: "#222222" }).svg;
		const REFERENCE = gradientReference(SVG, "#000000");

		expect(fillOf(SVG, ".svelte-qrcode-module")).toBe(REFERENCE);
		expect(anchorFill(SVG, "top-left", "outer")).toBe(REFERENCE);
		expect(anchorFill(SVG, "top-left", "inner")).toBe(REFERENCE);
	});

	it("explicit anchor colors beat gradient", () => {
		const SVG = build({ anchorsInnerColor: "#444444", anchorsOuterColor: "#333333", gradient: LINEAR_GRADIENT }).svg;

		expect(anchorFill(SVG, "top-left", "outer")).toBe("#333333");
		expect(anchorFill(SVG, "top-left", "inner")).toBe("#444444");
		expect(fillOf(SVG, ".svelte-qrcode-module")).toBe(gradientReference(SVG, "#000000"));
	});

	it("backgroundGradient replaces backgroundColor", () => {
		const SVG = build({ backgroundColor: "#eeeeee", backgroundGradient: RADIAL_GRADIENT }).svg;

		expect(fillOf(SVG, ".svelte-qrcode-background")).toBe(gradientReference(SVG, "#00ff00"));
		expect(parseSvg(SVG).querySelector("radialGradient")).not.toBeNull();
	});
});

describe("buildQrCode logo", () => {
	it("renders no logo when logoInBase64 and the fetched logo are empty", () => {
		const DOCUMENT = parseSvg(build({}).svg);

		expect(DOCUMENT.querySelector("image")).toBeNull();
		expect(DOCUMENT.querySelector(".svelte-qrcode-logo-background")).toBeNull();
	});

	it("renders the fetched logo for logoPath", () => {
		const IMAGE = parseSvg(build({ logoPath: "/logo.png" }, FETCHED_LOGO_DATA_URL).svg).querySelector("image");

		expect(IMAGE?.getAttribute("href")).toBe(FETCHED_LOGO_DATA_URL);
	});

	it("logoInBase64 wins over the fetched logo", () => {
		const IMAGE = parseSvg(
			build({ logoInBase64: LOGO_DATA_URL, logoPath: "/logo.png" }, FETCHED_LOGO_DATA_URL).svg,
		).querySelector("image");

		expect(IMAGE?.getAttribute("href")).toBe(LOGO_DATA_URL);
	});

	it("the logo background falls back to backgroundColor", () => {
		const SVG = build({ backgroundColor: "#123456", logoInBase64: LOGO_DATA_URL }).svg;

		expect(fillOf(SVG, ".svelte-qrcode-logo-background")).toBe("#123456");
	});

	it("logoBackgroundColor paints the logo background", () => {
		const SVG = build({ backgroundColor: "#123456", logoBackgroundColor: "#abcdef", logoInBase64: LOGO_DATA_URL }).svg;

		expect(fillOf(SVG, ".svelte-qrcode-logo-background")).toBe("#abcdef");
	});

	it.each(["javascript:alert(1)", "data:text/html,<script>alert(1)</script>", "https://example.com/logo.png"])(
		"fails for a logoInBase64 that is not a data:image/ URL: %s",
		(logoInBase64) => {
			expect(buildResult({ logoInBase64 }).isSuccess).toBe(false);
		},
	);

	it("warns when the logo covers more modules than error correction recovers", () => {
		expect(build({ logoInBase64: LOGO_DATA_URL, logoSize: 60 }).warnings.join("\n")).toMatch(/logo/i);
		expect(build({ logoSize: 60 }).warnings).toEqual([]);
	});
});

describe("buildQrCode validation", () => {
	it.each([
		{ label: "size 0", props: { size: 0 } },
		{ label: "size -1", props: { size: -1 } },
		{ label: "size NaN", props: { size: Number.NaN } },
		{ label: "size Infinity", props: { size: Number.POSITIVE_INFINITY } },
		{ label: "size NaN with width and height set", props: { height: 200, size: Number.NaN, width: 200 } },
		{ label: "width 0", props: { width: 0 } },
		{ label: "width -5", props: { width: -5 } },
		{ label: "height NaN", props: { height: Number.NaN } },
		{ label: "padding -1", props: { padding: -1 } },
		{ label: "padding NaN", props: { padding: Number.NaN } },
		{ label: "logoSize -1 without a logo", props: { logoSize: -1 } },
		{ label: "logoSize NaN", props: { logoSize: Number.NaN } },
		{ label: "logoPadding -1", props: { logoPadding: -1 } },
		{ label: "logoWidth -1", props: { logoWidth: -1 } },
		{ label: "logoHeight NaN", props: { logoHeight: Number.NaN } },
		{ label: "logoHeight Infinity", props: { logoHeight: Number.POSITIVE_INFINITY } },
	] satisfies { label: string; props: Partial<BuildProps> }[])("fails for $label", ({ props }) => {
		const RESULT = buildResult(props);

		expect(RESULT.isSuccess).toBe(false);
		expect(RESULT.isSuccess ? "" : RESULT.errorMessage).not.toBe("");
	});

	it("accepts logoSize 0, logoPadding 0, logoWidth 0 and logoHeight 0", () => {
		expect(buildResult({ logoHeight: 0, logoPadding: 0, logoSize: 0, logoWidth: 0 }).isSuccess).toBe(true);
	});

	it.each([
		{ label: "empty data", props: { data: "" } },
		{ label: "data beyond version 40 capacity", props: { data: "a".repeat(8000) } },
		{ label: "typeNumber too small for the data", props: { data: "a".repeat(200), typeNumber: 1 } },
		{ label: "unknown error correction level", props: { errorCorrectionLevel: "X" } },
		{
			label: "gradient with a single stop",
			props: { gradient: { colorStops: [{ color: "#000000", offsetInPercent: 0 }], type: "linear" } },
		},
		{ label: "invalid id", props: { id: "1abc" } },
		{ label: "title over 512 characters", props: { title: "t".repeat(513) } },
		{ label: "numeric title", props: { title: 42 } },
		{ label: "lone surrogate", props: { data: "a\uD800b" } },
	] satisfies { label: string; props: Record<string, unknown> }[])(
		"never throws; fails with a message for $label",
		({ props }) => {
			let result: BuildResult | undefined;

			expect(() => {
				// Some values are deliberately outside the prop types, as an untyped consumer could pass them
				result = buildResult(props as Partial<BuildProps>);
			}).not.toThrow();
			expect(result?.isSuccess).toBe(false);
			expect(result?.isSuccess === false ? result.errorMessage.length : 0).toBeGreaterThan(0);
		},
	);

	it("accepts a title of exactly 512 characters", () => {
		expect(buildResult({ title: "t".repeat(512) }).isSuccess).toBe(true);
	});

	it("counts the given title for the 512-character limit, even when it is blank", () => {
		expect(failureMessage({ title: " ".repeat(513) })).toMatch(/512/);
		expect(buildResult({ title: " ".repeat(512) }).isSuccess).toBe(true);
	});

	it.each([0, false, {}])("still fails for the non-string title %j", (title) => {
		// Deliberately outside the prop type, as an untyped consumer could pass it
		expect(failureMessage({ title: title as unknown as string })).toMatch(/^title must be a string/);
	});

	it.each([0, false, {}])("still fails for the non-string id %j", (id) => {
		// Deliberately outside the prop type, as an untyped consumer could pass it
		expect(failureMessage({ id: id as unknown as string })).toMatch(/^id must/);
	});
});

describe("buildQrCode downloadSvg", () => {
	it("is undefined unless shouldGenerateDownloadUrl", () => {
		expect(build({}).downloadSvg).toBeUndefined();
	});

	it("equals svg, with explicit width and height, when not responsive", () => {
		const RESULT = build({ height: 200, shouldGenerateDownloadUrl: true, width: 300 });
		const ROOT = rootOf(RESULT.downloadSvg ?? "");

		expect(RESULT.downloadSvg).toBe(RESULT.svg);
		expect([ROOT.getAttribute("width"), ROOT.getAttribute("height")]).toEqual(["300", "200"]);
	});

	it("keeps explicit width and height when responsive", () => {
		const RESULT = build({ height: 200, isResponsive: true, shouldGenerateDownloadUrl: true, width: 300 });
		const ROOT = rootOf(RESULT.downloadSvg ?? "");

		expect([ROOT.getAttribute("width"), ROOT.getAttribute("height")]).toEqual(["300", "200"]);
	});
});

describe("buildQrCode accessibility", () => {
	it.each([undefined, ""])('labels the svg "QR code" without a <title> for title %j', (title) => {
		const RESULT = build({ shouldGenerateDownloadUrl: true, title });

		[RESULT.svg, RESULT.downloadSvg ?? ""].forEach((svg) => {
			const ROOT = rootOf(svg);

			expect(ROOT.getAttribute("role")).toBe("img");
			expect(ROOT.getAttribute("aria-label")).toBe("QR code");
			expect(ROOT.querySelector("title")).toBeNull();
		});
	});

	// Blank = empty after `String.prototype.trim`, which also strips the non-breaking space
	it.each(["   ", "\n\t", " ", "  \n"])(
		'labels the svg "QR code" without a <title> for the blank title %j',
		(title) => {
			const RESULT = build({ isResponsive: true, shouldGenerateDownloadUrl: true, title });

			[RESULT.svg, RESULT.downloadSvg ?? ""].forEach((svg) => {
				const ROOT = rootOf(svg);

				expect(ROOT.getAttribute("aria-label")).toBe("QR code");
				expect(ROOT.querySelector("title")).toBeNull();
			});
		},
	);

	it("treats a null title like undefined", () => {
		// Deliberately outside the prop type, as an untyped consumer could pass it
		const ROOT = rootOf(build({ title: null as unknown as string }).svg);

		expect(ROOT.getAttribute("aria-label")).toBe("QR code");
		expect(ROOT.querySelector("title")).toBeNull();
	});

	it("keeps a non-blank title untrimmed", () => {
		const ROOT = rootOf(build({ title: "  Hi  " }).svg);

		expect(ROOT.getAttribute("aria-label")).toBe("  Hi  ");
		expect(ROOT.firstElementChild?.tagName).toBe("title");
		expect(ROOT.firstElementChild?.textContent).toBe("  Hi  ");
	});

	it("uses an escaped title as aria-label and first <title> child, in svg and downloadSvg", () => {
		const TITLE = 'Shop & "Café" <b>';
		const RESULT = build({ isResponsive: true, shouldGenerateDownloadUrl: true, title: TITLE });

		[RESULT.svg, RESULT.downloadSvg ?? ""].forEach((svg) => {
			const ROOT = rootOf(svg);

			expect(svg).not.toContain("<b>");
			expect(ROOT.getAttribute("role")).toBe("img");
			expect(ROOT.getAttribute("aria-label")).toBe(TITLE);
			expect(ROOT.firstElementChild?.tagName).toBe("title");
			expect(ROOT.firstElementChild?.textContent).toBe(TITLE);
		});
	});
});

describe("buildQrCode id", () => {
	it("becomes the svg id and the prefix of its gradient ids", () => {
		const RESULT = build({ backgroundGradient: RADIAL_GRADIENT, gradient: LINEAR_GRADIENT, id: "qr-code_1" });
		const DOCUMENT = parseSvg(RESULT.svg);
		const GRADIENT_IDS = [...DOCUMENT.querySelectorAll("linearGradient, radialGradient")].map((element) =>
			element.getAttribute("id"),
		);

		expect(DOCUMENT.documentElement.getAttribute("id")).toBe("qr-code_1");
		expect(GRADIENT_IDS).toHaveLength(2);
		GRADIENT_IDS.forEach((gradientId) => expect(gradientId?.startsWith("qr-code_1")).toBe(true));
	});

	it("treats a null id like undefined: no id attribute and the default gradient ids", () => {
		// Deliberately outside the prop type, as an untyped consumer could pass it
		const RESULT = buildResult({ gradient: LINEAR_GRADIENT, id: null as unknown as string });
		const DOCUMENT = parseSvg(RESULT.isSuccess ? RESULT.svg : "<svg/>");
		const GRADIENT_ID = DOCUMENT.querySelector("linearGradient")?.getAttribute("id") ?? "";

		expect(RESULT.isSuccess).toBe(true);
		expect(DOCUMENT.documentElement.hasAttribute("id")).toBe(false);
		expect(GRADIENT_ID.startsWith("svelte-qrcode-gradient-")).toBe(true);
	});

	it("accepts a 64-character id", () => {
		expect(buildResult({ id: `a${"b".repeat(63)}` }).isSuccess).toBe(true);
	});

	it.each(["1abc", "-abc", "a b", 'a"b', "", `a${"b".repeat(64)}`])(
		'fails for id %j with a message starting "id must start with a letter"',
		(id) => {
			expect(failureMessage({ id })).toMatch(/^id must start with a letter/);
		},
	);
});

// The expected strings are the outputs of the released v3.0.0 renderer for the same props (see `v3-golden-svgs.ts`)
describe("buildQrCode v3 parity", () => {
	it("a plain code renders the v3 markup", () => {
		expect(build({ data: "HELLO" }).svg).toBe(V3_PLAIN_SVG);
	});

	it("an id and a title with & < > \" ' render the v3 markup", () => {
		expect(build({ data: "HELLO", id: "qr-code", title: `Tom & Jerry <say> "hi" 'there'` }).svg).toBe(
			V3_ID_AND_TITLE_SVG,
		);
	});

	it("a responsive code with shouldGenerateDownloadUrl renders the v3 svg and download svg", () => {
		const RESULT = build({ data: "HELLO", isResponsive: true, shouldGenerateDownloadUrl: true, size: 200 });

		expect(RESULT.svg).toBe(V3_RESPONSIVE_SVG);
		expect(RESULT.downloadSvg).toBe(V3_RESPONSIVE_DOWNLOAD_SVG);
	});

	it("a gradient, rounded background edges and non-square shapes render the v3 markup", () => {
		const RESULT = build({
			anchorsInnerShape: "rounded",
			anchorsOuterShape: "extra-rounded",
			data: "HELLO",
			gradient: LINEAR_GRADIENT,
			hasBackgroundRoundedEdges: true,
			modulesShape: "tilted-square",
		});

		expect(RESULT.svg).toBe(V3_GRADIENT_SHAPES_SVG);
	});

	it("a base64 logo renders the v3 markup", () => {
		expect(build({ data: "HELLO", logoInBase64: LOGO_DATA_URL }).svg).toBe(V3_BASE64_LOGO_SVG);
	});
});

describe("buildQrCode XSS", () => {
	it.each([
		{ label: "color", props: { color: '"/><img src=x onerror=alert(1)>' } },
		{ label: "backgroundColor", props: { backgroundColor: '"/><img src=x onerror=alert(1)>' } },
		{ label: "title", props: { title: "</title><script>alert(1)</script><img src=x onerror=alert(1)>" } },
		{ label: "logoInBase64", props: { logoInBase64: 'data:image/png;base64,"/><img src=x onerror=alert(1)>' } },
	] satisfies { label: string; props: Partial<BuildProps> }[])("a $label payload injects no element", ({ props }) => {
		const RESULT = buildResult(props);
		// Either outcome is safe: the payload is escaped, or generation fails and renders nothing
		const INJECTED = RESULT.isSuccess ? parseSvg(RESULT.svg).querySelector("img, script, [onerror]") : null;

		expect(INJECTED).toBeNull();
		expect(RESULT.isSuccess ? rootOf(RESULT.svg).tagName : "svg").toBe("svg");
	});
});
