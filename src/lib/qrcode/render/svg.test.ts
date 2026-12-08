import type { Fill, RenderLogo, RenderOptions } from "./svg.js";
import type { Gradient } from "#lib/qrcode/types.js";
import type { QrMatrix } from "#lib/qrcode/encoder/encode.js";

import { describe, expect, it } from "vitest";

import { ANCHOR_POSITIONS, ANCHORS_INNER_SHAPES, ANCHORS_OUTER_SHAPES, MODULES_SHAPES } from "#lib/qrcode/types.js";
import { encodeQrCode } from "#lib/qrcode/encoder/encode.js";

import { BLACK, makeAnchorsFills, makeOptions, parseSvg, SVG_NAMESPACE } from "#test-helpers/render-svg.js";

import { renderQrCodeSvg } from "./svg.js";

// ─── Fixtures ─────────────────────────────────────────────────────────────────

const MATRIX = encodeQrCode({
	data: "https://example.com/svelte-qrcode",
	errorCorrectionLevel: "M",
	shouldPrependUtf8Bom: false,
	typeNumber: 0,
});

const LOGO: RenderLogo = {
	backgroundColor: "#ffffff",
	dataUrl: "data:image/png;base64,iVBORw0KGgo=",
	heightInPercent: 20,
	paddingInModules: 1,
	shouldRemoveModulesBehindLogo: true,
	widthInPercent: 20,
};

const TWO_STOP_GRADIENT: Gradient = {
	colorStops: [
		{ color: "#ff0000", offsetInPercent: 0 },
		{ color: "#0000ff", offsetInPercent: 100 },
	],
	rotationInDegrees: 45,
	type: "linear",
};

/** Any error message except an internal invariant violation (see `assertInvariant`). */
const CONSUMER_INPUT_ERROR = /^(?!svelte-qrcode invariant violated)/;

const INJECTIONS = ['red"/><script>alert(1)</script>', 'x" onload="alert(1)', "a'b&c<d>e"] as const;

// ─── Helpers ──────────────────────────────────────────────────────────────────

function render(overrides: Partial<RenderOptions> = {}, matrix: QrMatrix = MATRIX): ReturnType<typeof renderQrCodeSvg> {
	return renderQrCodeSvg(makeOptions(matrix, overrides));
}

/** Calls the renderer with deliberately invalid, untyped options. */
function renderUnchecked(overrides: Record<string, unknown>): ReturnType<typeof renderQrCodeSvg> {
	return renderQrCodeSvg({ ...makeOptions(MATRIX), ...overrides });
}

function getThrownError(action: () => unknown): Error | undefined {
	try {
		action();
	} catch (error) {
		return error instanceof Error ? error : new Error(`Non-Error thrown: ${String(error)}`);
	}

	return undefined;
}

function expectReadableError(action: () => unknown): void {
	const ERROR = getThrownError(action);

	expect(ERROR).toBeDefined();
	expect(ERROR?.constructor).toBe(Error);
	expect(ERROR?.message).toMatch(CONSUMER_INPUT_ERROR);
	expect(ERROR?.message.length).toBeGreaterThan(0);
}

function gradientFill(colorStops: Gradient["colorStops"], rotationInDegrees?: number): Fill {
	return { gradient: { colorStops, rotationInDegrees, type: "linear" }, type: "gradient" };
}

function makeStops(count: number): Gradient["colorStops"] {
	return Array.from({ length: count }, (_, index) => ({
		color: index % 2 === 0 ? "#000000" : "#333333",
		offsetInPercent: count === 1 ? 0 : (index * 100) / (count - 1),
	}));
}

/** Every attribute name/value pair of every element, in document order. */
function getAllAttributes(document: Document): { name: string; value: string }[] {
	return [...document.querySelectorAll("*")].flatMap((element) =>
		[...element.attributes].map((attribute) => ({ name: attribute.name, value: attribute.value })),
	);
}

function getElementTagNames(document: Document): string[] {
	return [...document.querySelectorAll("*")].map((element) => element.tagName);
}

// ─── Tests ────────────────────────────────────────────────────────────────────

describe("renderQrCodeSvg", () => {
	describe("document", () => {
		it("returns a single well-formed <svg> root in the SVG namespace", () => {
			const { svg } = render({ logo: LOGO });
			const DOCUMENT = parseSvg(svg);

			expect(DOCUMENT.querySelector("parsererror")).toBeNull();
			expect(DOCUMENT.documentElement.tagName).toBe("svg");
			expect(DOCUMENT.documentElement.namespaceURI).toBe(SVG_NAMESPACE);
			expect(svg.trim().startsWith("<svg")).toBe(true);
			expect(svg.trim().endsWith("</svg>")).toBe(true);
			expect(svg.match(/<svg[\s>]/g)).toHaveLength(1);
		});

		it("sets only a viewBox when responsive", () => {
			const ROOT = parseSvg(render({ height: 150, isResponsive: true, width: 300 }).svg).documentElement;

			expect(ROOT.hasAttribute("viewBox")).toBe(true);
			expect(ROOT.hasAttribute("width")).toBe(false);
			expect(ROOT.hasAttribute("height")).toBe(false);
		});

		it("sets width, height and viewBox when not responsive", () => {
			const ROOT = parseSvg(render({ height: 150, isResponsive: false, width: 300 }).svg).documentElement;

			expect(ROOT.getAttribute("width")).toBe("300");
			expect(ROOT.getAttribute("height")).toBe("150");
			expect(ROOT.hasAttribute("viewBox")).toBe(true);
		});
	});

	describe("result shape", () => {
		/** Escapes an attribute value the way the expected markup writes it (`escape.test.ts` pins this mapping). */
		function escapeAttributeValue(value: string): string {
			return value
				.replaceAll("&", "&amp;")
				.replaceAll("<", "&lt;")
				.replaceAll(">", "&gt;")
				.replaceAll('"', "&quot;")
				.replaceAll("'", "&#39;");
		}

		function assemble(attributes: object, content: string): string {
			const ATTRIBUTES_MARKUP = Object.entries(attributes)
				.map(([name, value]) => ` ${name}="${escapeAttributeValue(String(value))}"`)
				.join("");

			return `<svg${ATTRIBUTES_MARKUP}>${content}</svg>`;
		}

		it.each([
			["the defaults", {}],
			["an id and a title with markup characters", { idPrefix: "my-code", title: `Tom & "Jerry" <'x'>` }],
			["a responsive code", { isResponsive: true }],
			["a logo and a gradient", { logo: LOGO, modulesFill: gradientFill(TWO_STOP_GRADIENT.colorStops, 45) }],
		] satisfies [string, Partial<RenderOptions>][])(
			"svg is <svg>, then each attribute escaped in order, then content, then </svg> for %s",
			(_, overrides) => {
				const { attributes, content, svg } = render(overrides);

				expect(svg).toBe(assemble(attributes, content));
			},
		);

		it("lists the attributes role, aria-label, xmlns, version, width, height, viewBox in that order", () => {
			const { attributes } = render({ height: 150, isResponsive: false, width: 300 });

			expect(Object.keys(attributes)).toEqual(["role", "aria-label", "xmlns", "version", "width", "height", "viewBox"]);
			expect(attributes).toMatchObject({
				"aria-label": "QR code",
				height: "150",
				role: "img",
				version: "1.1",
				width: "300",
				xmlns: SVG_NAMESPACE,
			});
		});

		it("puts id first when an id prefix is set", () => {
			const { attributes } = render({ idPrefix: "my-code" });

			expect(Object.keys(attributes)[0]).toBe("id");
			expect(attributes.id).toBe("my-code");
		});

		it("omits width and height when responsive", () => {
			const { attributes } = render({ height: 150, isResponsive: true, width: 300 });

			expect(Object.keys(attributes)).toEqual(["role", "aria-label", "xmlns", "version", "viewBox"]);
		});

		it("keeps the viewBox of the parsed svg", () => {
			const { attributes, svg } = render({ height: 150, width: 300 });

			expect(attributes.viewBox).toBe(parseSvg(svg).documentElement.getAttribute("viewBox"));
			expect(attributes.viewBox.length).toBeGreaterThan(0);
		});

		it("holds the title raw in aria-label and escaped in svg", () => {
			const { attributes, svg } = render({ title: 'Tom & "Jerry"' });

			expect(attributes["aria-label"]).toBe('Tom & "Jerry"');
			expect(svg).toContain('aria-label="Tom &amp; &quot;Jerry&quot;"');
		});

		it("starts content with a <title> for a non-blank title", () => {
			const { content } = render({ title: "Pay me" });

			expect(content.startsWith("<title>Pay me</title>")).toBe(true);
		});

		it.each([
			["undefined", undefined],
			["empty", ""],
			["whitespace only", "  \t "],
		])("has no <title> in content for a(n) %s title", (_, title) => {
			const { attributes, content } = render({ title });

			expect(content).not.toContain("<title");
			expect(attributes["aria-label"]).toBe("QR code");
		});

		it("contains no root <svg> or </svg> tag in content", () => {
			const { content } = render({ idPrefix: "q", logo: LOGO, title: "Pay me" });

			expect(content).not.toMatch(/<svg[\s>]/);
			expect(content).not.toContain("</svg>");
			expect(content.length).toBeGreaterThan(0);
		});

		it("escapes a consumer title inside content", () => {
			const { content } = render({ title: "<script>alert(1)</script> & co" });

			expect(content).toContain("<title>&lt;script&gt;alert(1)&lt;/script&gt; &amp; co</title>");
			expect(content).not.toContain("<script>");
		});
	});

	describe("layers", () => {
		it("draws one background rect, three anchor groups with one outer and one inner path each, one module path", () => {
			const DOCUMENT = parseSvg(render().svg);
			const ANCHORS = DOCUMENT.querySelectorAll("g.svelte-qrcode-anchors");
			const GROUPS = [...DOCUMENT.querySelectorAll("g.svelte-qrcode-anchors > g[data-position]")];

			expect(DOCUMENT.querySelectorAll("rect.svelte-qrcode-background")).toHaveLength(1);
			expect(ANCHORS).toHaveLength(1);
			expect(GROUPS.map((group) => group.getAttribute("data-position")).sort()).toEqual([...ANCHOR_POSITIONS].sort());
			GROUPS.forEach((group) => {
				expect(group.querySelectorAll("path.svelte-qrcode-anchor-outer")).toHaveLength(1);
				expect(group.querySelectorAll("path.svelte-qrcode-anchor-inner")).toHaveLength(1);
			});

			expect(DOCUMENT.querySelectorAll("path.svelte-qrcode-module")).toHaveLength(1);
		});

		it("has no logo elements without a logo", () => {
			const DOCUMENT = parseSvg(render().svg);

			expect(DOCUMENT.querySelectorAll(".svelte-qrcode-logo-background, .svelte-qrcode-logo")).toHaveLength(0);
			expect(DOCUMENT.querySelectorAll("image")).toHaveLength(0);
		});

		it("draws the logo background rect and then the logo image, with preserveAspectRatio meet", () => {
			const DOCUMENT = parseSvg(render({ logo: LOGO }).svg);
			const ELEMENTS = [...DOCUMENT.querySelectorAll(".svelte-qrcode-logo-background, .svelte-qrcode-logo")];

			expect(ELEMENTS.map((element) => `${element.tagName}.${element.getAttribute("class") ?? ""}`)).toEqual([
				"rect.svelte-qrcode-logo-background",
				"image.svelte-qrcode-logo",
			]);
			expect(ELEMENTS[1].getAttribute("preserveAspectRatio")).toBe("xMidYMid meet");
		});

		it('rounds the background corners with rx="10" only when requested', () => {
			const ROUNDED = parseSvg(render({ hasBackgroundRoundedEdges: true }).svg);
			const SQUARE = parseSvg(render({ hasBackgroundRoundedEdges: false }).svg);

			expect(ROUNDED.querySelector("rect.svelte-qrcode-background")?.getAttribute("rx")).toBe("10");
			expect(SQUARE.querySelector("rect.svelte-qrcode-background")?.getAttribute("rx") ?? "0").not.toBe("10");
		});
	});

	describe("coordinates", () => {
		const AWKWARD = { height: 211, paddingInModules: 3, width: 333 } as const;

		function expectCleanNumbers(svg: string): void {
			const WITHOUT_DATA_URL = svg.replace(/data:image\/[^"]*/g, "");

			expect(WITHOUT_DATA_URL).not.toMatch(/\d\.\d{3,}/);
			// Standalone numbers only: a hash suffix such as "gradient-0abc" is not a coordinate
			const NUMBERS = WITHOUT_DATA_URL.match(/(?<![\w-])-?\d[\d.]*/g) ?? [];

			expect(NUMBERS.filter((token) => Object.is(Number(token), -0))).toEqual([]);
			expect(WITHOUT_DATA_URL).not.toMatch(/NaN|Infinity|e[+-]\d/);
		}

		it.each(MODULES_SHAPES)("modules shape %s: at most 2 decimals, no -0, NaN or Infinity", (modulesShape) => {
			expectCleanNumbers(render({ ...AWKWARD, hasGappedModules: true, logo: LOGO, modulesShape }).svg);
			expectCleanNumbers(render({ ...AWKWARD, modulesShape }).svg);
		});

		it.each(ANCHORS_OUTER_SHAPES)("anchors outer shape %s: clean numbers", (anchorsOuterShape) => {
			expectCleanNumbers(render({ ...AWKWARD, anchorsOuterShape }).svg);
		});

		it.each(ANCHORS_INNER_SHAPES)("anchors inner shape %s: clean numbers", (anchorsInnerShape) => {
			expectCleanNumbers(render({ ...AWKWARD, anchorsInnerShape }).svg);
		});

		it("writes a coordinate that rounds to zero from below as 0, never -0", () => {
			// 1 × 1 px with a 0.5° linear gradient: the gradient axis starts about 0.004 px left of the origin
			const FILL: Fill = { gradient: { ...TWO_STOP_GRADIENT, rotationInDegrees: 0.5 }, type: "gradient" };

			expectCleanNumbers(render({ height: 1, modulesFill: FILL, width: 1 }).svg);
		});

		it("gradient coordinates are clean too", () => {
			const FILL: Fill = {
				gradient: { ...TWO_STOP_GRADIENT, rotationInDegrees: 33.333 },
				type: "gradient",
			};

			expectCleanNumbers(render({ ...AWKWARD, backgroundFill: FILL, modulesFill: FILL }).svg);
			expectCleanNumbers(
				render({ ...AWKWARD, modulesFill: { gradient: { ...TWO_STOP_GRADIENT, type: "radial" }, type: "gradient" } })
					.svg,
			);
		});
	});

	describe("determinism", () => {
		it.each([
			["modules", { modulesShape: "tilted-square" }],
			["outer", { anchorsOuterShape: "jagged" }],
			["outer", { anchorsOuterShape: "tilted" }],
			["inner", { anchorsInnerShape: "burst" }],
			["inner", { anchorsInnerShape: "jagged" }],
			["inner", { anchorsInnerShape: "tilted" }],
		] as const)("%s %o renders the same SVG for identical options", (_, overrides) => {
			const FIRST = render(overrides).svg;
			const SECOND = render(overrides).svg;

			expect(SECOND).toBe(FIRST);
		});
	});

	describe("idPrefix", () => {
		it("leaves the <svg> without an id when no prefix is given", () => {
			expect(parseSvg(render().svg).documentElement.hasAttribute("id")).toBe(false);
		});

		it.each(["a", "Qr", "A_b-9", `q${"x".repeat(63)}`])("accepts %j and uses it as the <svg> id", (idPrefix) => {
			expect(parseSvg(render({ idPrefix }).svg).documentElement.getAttribute("id")).toBe(idPrefix);
		});

		it.each([
			["empty", ""],
			["leading digit", "1abc"],
			["leading dash", "-abc"],
			["leading underscore", "_abc"],
			["space", "a b"],
			["dot", "a.b"],
			["quote", 'a"b'],
			["65 characters", `q${"x".repeat(64)}`],
		])("rejects %s with an Error starting with 'id must start with a letter'", (_, idPrefix) => {
			const ERROR = getThrownError(() => render({ idPrefix }));

			expect(ERROR).toBeInstanceOf(Error);
			expect(ERROR?.message.startsWith("id must start with a letter")).toBe(true);
		});
	});

	describe("escaping", () => {
		function expectSafe(svg: string, expectedRawValue: string, baselineSvg: string): void {
			const DOCUMENT = parseSvg(svg);
			const BASELINE = parseSvg(baselineSvg);
			const ATTRIBUTE_NAMES = getAllAttributes(DOCUMENT).map((attribute) => attribute.name);

			expect(DOCUMENT.querySelector("parsererror")).toBeNull();
			expect(getElementTagNames(DOCUMENT)).toEqual(getElementTagNames(BASELINE));
			expect(ATTRIBUTE_NAMES).toEqual(getAllAttributes(BASELINE).map((attribute) => attribute.name));
			expect(ATTRIBUTE_NAMES).not.toContain("onload");
			expect(getAllAttributes(DOCUMENT).map((attribute) => attribute.value)).toContain(expectedRawValue);
		}

		function solid(color: string): Fill {
			return { color, type: "solid" };
		}

		function gradient(color: string): Fill {
			return gradientFill([
				{ color, offsetInPercent: 0 },
				{ color: "#0000ff", offsetInPercent: 100 },
			]);
		}

		it.each(INJECTIONS)("escapes a modules color %j", (color) => {
			expectSafe(render({ modulesFill: solid(color) }).svg, color, render({ modulesFill: solid("red") }).svg);
		});

		it.each(INJECTIONS)("escapes a background color %j", (color) => {
			expectSafe(render({ backgroundFill: solid(color) }).svg, color, render({ backgroundFill: solid("red") }).svg);
		});

		it.each(INJECTIONS)("escapes outer and inner anchor colors %j", (color) => {
			const INJECTED = makeAnchorsFills({ inner: solid("blue"), outer: solid(color) });
			const INNER_INJECTED = makeAnchorsFills({ inner: solid(color), outer: solid("blue") });
			const BASELINE = render({ anchorsFills: makeAnchorsFills({ inner: solid("blue"), outer: solid("red") }) }).svg;

			expectSafe(render({ anchorsFills: INJECTED }).svg, color, BASELINE);
			expectSafe(render({ anchorsFills: INNER_INJECTED }).svg, color, BASELINE);
		});

		it.each(INJECTIONS)("escapes a gradient stop color %j", (color) => {
			expectSafe(render({ modulesFill: gradient(color) }).svg, color, render({ modulesFill: gradient("red") }).svg);
		});

		it.each(INJECTIONS)("escapes a logo background color %j", (color) => {
			expectSafe(
				render({ logo: { ...LOGO, backgroundColor: color } }).svg,
				color,
				render({ logo: { ...LOGO, backgroundColor: "red" } }).svg,
			);
		});

		it.each(INJECTIONS.map((injection) => `data:image/png;base64,${injection}`))(
			"escapes a logo data URL %j",
			(dataUrl) => {
				expectSafe(render({ logo: { ...LOGO, dataUrl } }).svg, dataUrl, render({ logo: LOGO }).svg);
			},
		);
	});

	describe("invalid options", () => {
		it.each([
			["width NaN", { width: Number.NaN }],
			["width Infinity", { width: Number.POSITIVE_INFINITY }],
			["width 0", { width: 0 }],
			["width -1", { width: -1 }],
			["height NaN", { height: Number.NaN }],
			["height Infinity", { height: Number.POSITIVE_INFINITY }],
			["height 0", { height: 0 }],
			["height -10", { height: -10 }],
			["padding -1", { paddingInModules: -1 }],
			["padding NaN", { paddingInModules: Number.NaN }],
			["padding Infinity", { paddingInModules: Number.POSITIVE_INFINITY }],
			["unknown modules shape", { modulesShape: "triangle" }],
			["unknown outer shape", { anchorsOuterShape: "triangle" }],
			["unknown inner shape", { anchorsInnerShape: "triangle" }],
			["modules color not a string", { modulesFill: { color: 123, type: "solid" } }],
			["background color null", { backgroundFill: { color: null, type: "solid" } }],
			[
				"anchor outer color undefined",
				{ anchorsFills: makeAnchorsFills({ inner: BLACK, outer: { type: "solid" } as Fill }) },
			],
			[
				"anchor inner color a number",
				{ anchorsFills: makeAnchorsFills({ inner: { color: 0, type: "solid" } as unknown as Fill, outer: BLACK }) },
			],
			[
				"gradient stop color not a string",
				{
					modulesFill: gradientFill([
						{ color: 1, offsetInPercent: 0 },
						{ color: "#000", offsetInPercent: 100 },
					] as unknown as Gradient["colorStops"]),
				},
			],
			[
				"missing top-right anchor fill",
				{ anchorsFills: { "bottom-left": { inner: BLACK, outer: BLACK }, "top-left": { inner: BLACK, outer: BLACK } } },
			],
			[
				"missing bottom-left anchor fill",
				{ anchorsFills: { "top-left": { inner: BLACK, outer: BLACK }, "top-right": { inner: BLACK, outer: BLACK } } },
			],
		])("throws a readable Error on %s", (_, overrides) => {
			expectReadableError(() => renderUnchecked(overrides));
		});

		describe("gradients", () => {
			it.each([
				["0 stops", makeStops(0)],
				["1 stop", makeStops(1)],
				["101 stops", makeStops(101)],
				[
					"offset NaN",
					[
						{ color: "#000", offsetInPercent: Number.NaN },
						{ color: "#fff", offsetInPercent: 100 },
					],
				],
				[
					"offset Infinity",
					[
						{ color: "#000", offsetInPercent: 0 },
						{ color: "#fff", offsetInPercent: Number.POSITIVE_INFINITY },
					],
				],
				[
					"offset -1",
					[
						{ color: "#000", offsetInPercent: -1 },
						{ color: "#fff", offsetInPercent: 100 },
					],
				],
				[
					"offset 100.5",
					[
						{ color: "#000", offsetInPercent: 0 },
						{ color: "#fff", offsetInPercent: 100.5 },
					],
				],
			])("throws a readable Error on %s, whichever layer uses the gradient", (_, colorStops) => {
				const FILL = gradientFill(colorStops);

				expectReadableError(() => render({ modulesFill: FILL }));
				expectReadableError(() => render({ backgroundFill: FILL }));
				expectReadableError(() => render({ anchorsFills: makeAnchorsFills({ inner: BLACK, outer: FILL }) }));
				expectReadableError(() => render({ anchorsFills: makeAnchorsFills({ inner: FILL, outer: BLACK }) }));
			});

			it.each([Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])(
				"throws a readable Error on rotation %s",
				(rotationInDegrees) => {
					expectReadableError(() => render({ modulesFill: gradientFill(makeStops(2), rotationInDegrees) }));
				},
			);

			it.each([
				["2 stops", 2],
				["100 stops", 100],
			])("accepts %s", (_, count) => {
				expect(() => render({ modulesFill: gradientFill(makeStops(count)) })).not.toThrow();
			});

			it("accepts offsets exactly 0 and 100 and a negative rotation", () => {
				expect(() => render({ modulesFill: gradientFill(makeStops(2), -90) })).not.toThrow();
			});
		});

		describe("logo", () => {
			it.each([
				["https URL", "https://example.com/logo.png"],
				["javascript URL", "javascript:alert(1)"],
				["non-image data URL", "data:text/html,<script>alert(1)</script>"],
				["leading space", " data:image/png;base64,AAAA"],
				["empty", ""],
			])("rejects a %s as data URL", (_, dataUrl) => {
				expectReadableError(() => render({ logo: { ...LOGO, dataUrl } }));
			});

			it.each([
				["width NaN", { widthInPercent: Number.NaN }],
				["width Infinity", { widthInPercent: Number.POSITIVE_INFINITY }],
				["width -1", { widthInPercent: -1 }],
				["height NaN", { heightInPercent: Number.NaN }],
				["height -5", { heightInPercent: -5 }],
				["padding -1", { paddingInModules: -1 }],
				["background color not a string", { backgroundColor: 42 }],
			])("throws a readable Error on logo %s", (_, overrides) => {
				expectReadableError(() => renderUnchecked({ logo: { ...LOGO, ...overrides } }));
			});

			it("accepts a logo width of 0", () => {
				expect(() => render({ logo: { ...LOGO, widthInPercent: 0 } })).not.toThrow();
			});
		});

		it("accepts padding 0", () => {
			expect(() => render({ paddingInModules: 0 })).not.toThrow();
		});
	});

	describe("anchor shape warnings", () => {
		const CIRCLE_FRAME_WARNING =
			'anchorsOuterShape "circle" only scans reliably with anchorsInnerShape "circle": the QR code may not scan. Use anchorsInnerShape "circle" or another anchorsOuterShape.';
		// Covers most of the symbol and the finder patterns, so the logo check warns too
		const OVERSIZED_LOGO: RenderLogo = { ...LOGO, heightInPercent: 90, widthInPercent: 90 };

		it.each(["square", "rounded", "dots", "tilted"] as const)(
			"warns exactly once (not once per anchor) for the circle frame with the %s core",
			(anchorsInnerShape) => {
				expect(render({ anchorsInnerShape, anchorsOuterShape: "circle" }).warnings).toEqual([CIRCLE_FRAME_WARNING]);
			},
		);

		it("does not warn for the circle frame with the circle core", () => {
			expect(render({ anchorsInnerShape: "circle", anchorsOuterShape: "circle" }).warnings).toEqual([]);
		});

		it("does not warn for the circle core in another frame", () => {
			expect(render({ anchorsInnerShape: "circle", anchorsOuterShape: "squircle" }).warnings).toEqual([]);
		});

		it("puts the anchor warning before the logo warnings", () => {
			const LOGO_WARNINGS = render({ logo: OVERSIZED_LOGO }).warnings;
			const WARNINGS = render({
				anchorsInnerShape: "square",
				anchorsOuterShape: "circle",
				logo: OVERSIZED_LOGO,
			}).warnings;

			expect(LOGO_WARNINGS.length).toBeGreaterThan(0);
			expect(LOGO_WARNINGS).not.toContain(CIRCLE_FRAME_WARNING);
			expect(WARNINGS).toEqual([CIRCLE_FRAME_WARNING, ...LOGO_WARNINGS]);
		});
	});
});
