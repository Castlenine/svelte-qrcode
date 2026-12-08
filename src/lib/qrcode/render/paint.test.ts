import type { Fill, RenderOptions } from "./svg.js";
import type { Gradient } from "#lib/qrcode/types.js";

import { beforeAll, describe, expect, it } from "vitest";

import {
	ensureResvg,
	getRgb,
	makeAnchorsFills,
	makeMatrix,
	makeOptions,
	parseSvg,
	rasterize,
	WHITE,
} from "#test-helpers/render-svg.js";

import { renderQrCodeSvg } from "./svg.js";

// ─── Fixtures ─────────────────────────────────────────────────────────────────

const RED_TO_BLUE = [
	{ color: "#ff0000", offsetInPercent: 0 },
	{ color: "#0000ff", offsetInPercent: 100 },
] as const;

// Version 1, every non-finder module dark
const FULL_MATRIX = makeMatrix(21, () => true);
// Version 1, finder patterns only
const EMPTY_MATRIX = makeMatrix(21, () => false);

// ─── Helpers ──────────────────────────────────────────────────────────────────

function gradientFill(type: Gradient["type"], rotationInDegrees?: number): Fill {
	return { gradient: { colorStops: RED_TO_BLUE, rotationInDegrees, type }, type: "gradient" };
}

function linearFill(colorStops: Gradient["colorStops"]): Fill {
	return { gradient: { colorStops, type: "linear" }, type: "gradient" };
}

function render(overrides: Partial<RenderOptions> = {}): string {
	return renderQrCodeSvg(makeOptions(FULL_MATRIX, overrides)).svg;
}

function getGradients(document: Document): Element[] {
	return [...document.querySelectorAll("defs linearGradient, defs radialGradient")];
}

function getUrlId(fill: string | null): string | undefined {
	return /^url\(#([^)]+)\)$/.exec(fill ?? "")?.[1];
}

/** Red share of a pixel on the red→blue gradient: 1 at the 0% stop, 0 at the 100% stop. */
function getRedShare(svg: string, widthInPx: number, x: number, y: number): number {
	const { blue, red } = getRgb(rasterize(svg, widthInPx), x, y);

	return red / (red + blue);
}

// ─── Tests ────────────────────────────────────────────────────────────────────

beforeAll(async () => {
	await ensureResvg();
});

describe("renderQrCodeSvg gradients", () => {
	describe("definitions", () => {
		it("emits the gradient in <defs> with userSpaceOnUse and references it from the fill with url(#id)", () => {
			const DOCUMENT = parseSvg(render({ modulesFill: gradientFill("linear", 0) }));
			const GRADIENTS = getGradients(DOCUMENT);
			const MODULE_FILL = DOCUMENT.querySelector("path.svelte-qrcode-module")?.getAttribute("fill") ?? null;

			expect(GRADIENTS).toHaveLength(1);
			expect(GRADIENTS[0].tagName).toBe("linearGradient");
			expect(GRADIENTS[0].getAttribute("gradientUnits")).toBe("userSpaceOnUse");
			expect(getUrlId(MODULE_FILL)).toBe(GRADIENTS[0].getAttribute("id"));
		});

		it("emits a radialGradient for a radial gradient", () => {
			const GRADIENTS = getGradients(parseSvg(render({ backgroundFill: gradientFill("radial") })));

			expect(GRADIENTS.map((gradient) => gradient.tagName)).toEqual(["radialGradient"]);
			expect(GRADIENTS[0].getAttribute("gradientUnits")).toBe("userSpaceOnUse");
		});

		it("emits no gradient definition for solid fills", () => {
			expect(getGradients(parseSvg(render()))).toHaveLength(0);
		});

		it("references the gradient from anchors and background fills too", () => {
			const FILL = gradientFill("linear", 30);
			const DOCUMENT = parseSvg(
				render({ anchorsFills: makeAnchorsFills({ inner: FILL, outer: FILL }), backgroundFill: FILL }),
			);
			const IDS = new Set(getGradients(DOCUMENT).map((gradient) => gradient.getAttribute("id")));
			const FILLS = [
				...DOCUMENT.querySelectorAll(
					"rect.svelte-qrcode-background, path.svelte-qrcode-anchor-outer, path.svelte-qrcode-anchor-inner",
				),
			].map((element) => getUrlId(element.getAttribute("fill")));

			expect(FILLS).toHaveLength(7);
			FILLS.forEach((id) => {
				expect(IDS.has(id ?? null)).toBe(true);
			});
		});
	});

	describe("ids", () => {
		it("are svelte-qrcode-gradient-<hash> without idPrefix, and the <svg> has no id", () => {
			const DOCUMENT = parseSvg(render({ modulesFill: gradientFill("linear", 0) }));

			expect(getGradients(DOCUMENT)[0].getAttribute("id")).toMatch(/^svelte-qrcode-gradient-[^\s-]\S*$/);
			expect(DOCUMENT.documentElement.hasAttribute("id")).toBe(false);
		});

		it("are <idPrefix>-gradient-<hash> with an idPrefix, and the <svg> carries the prefix as id", () => {
			const DOCUMENT = parseSvg(render({ idPrefix: "my-qr", modulesFill: gradientFill("linear", 0) }));

			expect(getGradients(DOCUMENT)[0].getAttribute("id")).toMatch(/^my-qr-gradient-[^\s-]\S*$/);
			expect(DOCUMENT.documentElement.getAttribute("id")).toBe("my-qr");
		});

		it("are deterministic for the same definition", () => {
			const FIRST = getGradients(parseSvg(render({ modulesFill: gradientFill("linear", 10) })))[0];
			const SECOND = getGradients(parseSvg(render({ modulesFill: gradientFill("linear", 10) })))[0];

			expect(SECOND.getAttribute("id")).toBe(FIRST.getAttribute("id"));
		});

		it.each([
			["rotation", gradientFill("linear", 10), gradientFill("linear", 20)],
			["type", gradientFill("linear"), gradientFill("radial")],
			[
				"stop color",
				gradientFill("linear", 0),
				linearFill([RED_TO_BLUE[0], { color: "#00ff00", offsetInPercent: 100 }]),
			],
			[
				"stop offset",
				gradientFill("linear", 0),
				linearFill([RED_TO_BLUE[0], { ...RED_TO_BLUE[1], offsetInPercent: 50 }]),
			],
		])("differ when the %s differs", (_, firstFill, secondFill) => {
			const DOCUMENT = parseSvg(render({ backgroundFill: firstFill, modulesFill: secondFill }));
			const IDS = getGradients(DOCUMENT).map((gradient) => gradient.getAttribute("id"));
			const BACKGROUND_ID = getUrlId(
				DOCUMENT.querySelector("rect.svelte-qrcode-background")?.getAttribute("fill") ?? null,
			);
			const MODULE_ID = getUrlId(DOCUMENT.querySelector("path.svelte-qrcode-module")?.getAttribute("fill") ?? null);

			expect(new Set(IDS).size).toBe(IDS.length);
			expect(BACKGROUND_ID).not.toBe(MODULE_ID);
			expect(IDS).toContain(BACKGROUND_ID);
			expect(IDS).toContain(MODULE_ID);
		});
	});

	describe("painted area", () => {
		it("a 0° linear gradient runs from the left edge to the right edge of the whole width", () => {
			const SVG = render({ backgroundFill: gradientFill("linear", 0), height: 100, paddingInModules: 4, width: 290 });

			expect(getRedShare(SVG, 290, 0, 2)).toBeGreaterThan(0.97);
			expect(getRedShare(SVG, 290, 289, 2)).toBeLessThan(0.03);
			expect(getRedShare(SVG, 290, 145, 2)).toBeCloseTo(0.5, 1);
			expect(getRedShare(SVG, 290, 72, 2)).toBeCloseTo(0.75, 1);
		});

		it("a 90° linear gradient runs from the top edge to the bottom edge of the whole height", () => {
			const SVG = render({ backgroundFill: gradientFill("linear", 90), height: 290, paddingInModules: 4, width: 100 });

			expect(getRedShare(SVG, 100, 2, 0)).toBeGreaterThan(0.97);
			expect(getRedShare(SVG, 100, 2, 289)).toBeLessThan(0.03);
			expect(getRedShare(SVG, 100, 2, 145)).toBeCloseTo(0.5, 1);
			expect(getRedShare(SVG, 100, 2, 217)).toBeCloseTo(0.25, 1);
		});

		it("a radial gradient is centered on the whole area and reaches its corners", () => {
			// No data modules, so the background shows at the center of the symbol
			const SVG = renderQrCodeSvg(
				makeOptions(EMPTY_MATRIX, { backgroundFill: gradientFill("radial"), height: 150, width: 300 }),
			).svg;

			expect(getRedShare(SVG, 300, 150, 75)).toBeGreaterThan(0.97);
			expect(getRedShare(SVG, 300, 0, 0)).toBeLessThan(0.05);
			expect(getRedShare(SVG, 300, 299, 149)).toBeLessThan(0.05);
			// Halfway from the center to the bottom-right corner (no finder pattern there): the 50% point
			expect(getRedShare(SVG, 300, 225, 112)).toBeCloseTo(0.5, 1);
		});

		it("a modules gradient spans the whole width, padding included, not just the modules", () => {
			// 21 modules + 2 × 4 padding = 29 modules of 10 px; column 0 of the symbol sits at x 40–50 px
			const SVG = render({
				backgroundFill: WHITE,
				modulesFill: gradientFill("linear", 0),
				paddingInModules: 4,
				width: 290,
				height: 290,
			});

			const LEFT_MODULE = getRedShare(SVG, 290, 45, 145);
			const RIGHT_MODULE = getRedShare(SVG, 290, 245, 145);

			expect(LEFT_MODULE).toBeCloseTo(1 - 45 / 290, 1);
			expect(RIGHT_MODULE).toBeCloseTo(1 - 245 / 290, 1);
		});

		it("an anchors gradient spans the whole width too", () => {
			const FILL = gradientFill("linear", 0);
			const SVG = render({
				anchorsFills: makeAnchorsFills({ inner: FILL, outer: FILL }),
				height: 290,
				paddingInModules: 4,
				width: 290,
			});

			// Outer ring, middle row of each top anchor: x 40–50 px (top-left) and 240–250 px (top-right)
			expect(getRedShare(SVG, 290, 45, 75)).toBeCloseTo(1 - 45 / 290, 1);
			expect(getRedShare(SVG, 290, 245, 75)).toBeCloseTo(1 - 245 / 290, 1);
		});
	});
});
