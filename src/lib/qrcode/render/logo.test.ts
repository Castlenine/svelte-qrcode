import type { ErrorCorrectionLevel } from "$lib/qrcode/types.js";
import type { QrMatrix } from "$lib/qrcode/encoder/encode.js";
import type { Raster } from "$test-helpers/render-svg.js";
import type { RenderLogo, RenderOptions } from "./svg.js";

import { beforeAll, describe, expect, it, vi } from "vitest";

import { ANCHOR_POSITIONS } from "$lib/qrcode/types.js";
import { encodeQrCode } from "$lib/qrcode/encoder/encode.js";

import {
	ensureResvg,
	getFinderOrigin,
	getModule,
	isDarkPixel,
	isFinderCell,
	makeOptions,
	parseSvg,
	rasterize,
	removeLogoLayer,
} from "$test-helpers/render-svg.js";

import { renderQrCodeSvg } from "./svg.js";

// ─── Fixtures ─────────────────────────────────────────────────────────────────

const LOGO: RenderLogo = {
	backgroundColor: "#00ff00",
	dataUrl: "data:image/png;base64,iVBORw0KGgo=",
	heightInPercent: 20,
	paddingInModules: 1,
	shouldRemoveModulesBehindLogo: true,
	widthInPercent: 20,
};

// Version 2: 25 modules; 25 × 25 − 3 × 49 = 478 non-finder modules
const MATRICES: Readonly<Record<ErrorCorrectionLevel, QrMatrix>> = {
	H: encodeQrCode({ data: "LOGO", errorCorrectionLevel: "H", shouldPrependUtf8Bom: false, typeNumber: 2 }),
	L: encodeQrCode({ data: "LOGO", errorCorrectionLevel: "L", shouldPrependUtf8Bom: false, typeNumber: 2 }),
	M: encodeQrCode({ data: "LOGO", errorCorrectionLevel: "M", shouldPrependUtf8Bom: false, typeNumber: 2 }),
	Q: encodeQrCode({ data: "LOGO", errorCorrectionLevel: "Q", shouldPrependUtf8Bom: false, typeNumber: 2 }),
};

const MATRIX = MATRICES.H;

// No padding, so 1 module = 10 px horizontally
const PIXELS_PER_MODULE = 10;
const WIDTH = MATRIX.size * PIXELS_PER_MODULE;

// ─── Helpers ──────────────────────────────────────────────────────────────────

interface Rect {
	height: number;
	width: number;
	x: number;
	y: number;
}

function render(overrides: Partial<RenderOptions> = {}, matrix: QrMatrix = MATRIX): ReturnType<typeof renderQrCodeSvg> {
	return renderQrCodeSvg(makeOptions(matrix, { height: WIDTH, paddingInModules: 0, width: WIDTH, ...overrides }));
}

function getRect(element: Element | null): Rect {
	return {
		height: Number(element?.getAttribute("height")),
		width: Number(element?.getAttribute("width")),
		x: Number(element?.getAttribute("x")),
		y: Number(element?.getAttribute("y")),
	};
}

function getLogoRects(svg: string): { background: Rect; image: Rect } {
	const DOCUMENT = parseSvg(svg);

	return {
		background: getRect(DOCUMENT.querySelector("rect.svelte-qrcode-logo-background")),
		image: getRect(DOCUMENT.querySelector("image.svelte-qrcode-logo")),
	};
}

/** Raster of the module and anchor layers, with the logo layer removed. */
function renderWithoutLogo(logo: RenderLogo): Raster {
	return rasterize(removeLogoLayer(render({ logo }).svg), WIDTH);
}

function isCellDrawn(raster: Raster, row: number, column: number): boolean {
	return isDarkPixel(raster, (column + 0.5) * PIXELS_PER_MODULE, (row + 0.5) * PIXELS_PER_MODULE);
}

function getCells(isIncluded: (row: number, column: number) => boolean): { column: number; row: number }[] {
	return Array.from({ length: MATRIX.size * MATRIX.size }, (_, index) => ({
		column: index % MATRIX.size,
		row: Math.floor(index / MATRIX.size),
	})).filter(({ column, row }) => !isFinderCell(MATRIX.size, row, column) && isIncluded(row, column));
}

function logoOfModules(sizeInModules: number, paddingInModules = 0): RenderLogo {
	const PERCENT = (sizeInModules / MATRIX.size) * 100;

	return { ...LOGO, heightInPercent: PERCENT, paddingInModules, widthInPercent: PERCENT };
}

// ─── Tests ────────────────────────────────────────────────────────────────────

beforeAll(async () => {
	await ensureResvg();
});

describe("renderQrCodeSvg logo", () => {
	describe("layout", () => {
		it("centers a 5-module logo (20%) inside a background rect padded by 1 module", () => {
			// 250 × 500 px: modules are 10 px wide and 20 px tall
			const { background, image } = getLogoRects(render({ height: 500, logo: LOGO }).svg);

			expect(image).toEqual({ height: 100, width: 50, x: 100, y: 200 });
			expect(background).toEqual({ height: 140, width: 70, x: 90, y: 180 });
		});

		it("supports a fractional padding in modules", () => {
			const { background, image } = getLogoRects(render({ logo: { ...LOGO, paddingInModules: 0.5 } }).svg);

			expect(image).toEqual({ height: 50, width: 50, x: 100, y: 100 });
			expect(background).toEqual({ height: 60, width: 60, x: 95, y: 95 });
		});

		it("accounts for the quiet zone when the QR code has padding", () => {
			// 25 + 2 × 2 = 29 modules of 10 px; the logo is centered on the 290 px width
			const { background, image } = getLogoRects(
				render({ height: 290, logo: LOGO, paddingInModules: 2, width: 290 }).svg,
			);

			expect(image.x + image.width / 2).toBe(145);
			expect(image.y + image.height / 2).toBe(145);
			expect(Number.isInteger(image.width / PIXELS_PER_MODULE)).toBe(true);
			expect(background.x).toBe(image.x - PIXELS_PER_MODULE);
			expect(background.width).toBe(image.width + 2 * PIXELS_PER_MODULE);
		});

		it.each([3, 11.3, 17, 23, 31.7, 46, 60])(
			// The snapping direction (nearest vs up) is not specified: both stay under 2 modules from the request
			"snaps a %s% logo to a whole, odd number of modules less than 2 modules from the requested size, centered",
			(percent) => {
				const { image } = getLogoRects(
					render({ logo: { ...LOGO, heightInPercent: percent, widthInPercent: percent } }).svg,
				);
				const WIDTH_IN_MODULES = image.width / PIXELS_PER_MODULE;
				const REQUESTED_IN_MODULES = (percent / 100) * MATRIX.size;

				expect(Number.isInteger(WIDTH_IN_MODULES)).toBe(true);
				expect(WIDTH_IN_MODULES % 2).toBe(1);
				expect(Math.abs(WIDTH_IN_MODULES - REQUESTED_IN_MODULES)).toBeLessThan(2);
				expect(image.x + image.width / 2).toBe(WIDTH / 2);
				expect(image.y + image.height / 2).toBe(WIDTH / 2);
			},
		);

		it("fills the background rect with the logo background color and puts the data URL on the image", () => {
			const DOCUMENT = parseSvg(render({ logo: LOGO }).svg);
			const IMAGE = DOCUMENT.querySelector("image.svelte-qrcode-logo");
			const IMAGE_VALUES = [...(IMAGE?.attributes ?? [])].map((attribute) => attribute.value);

			expect(DOCUMENT.querySelector("rect.svelte-qrcode-logo-background")?.getAttribute("fill")).toBe("#00ff00");
			expect(IMAGE_VALUES).toContain(LOGO.dataUrl);
		});
	});

	describe("excavation", () => {
		it("skips every module whose cell intersects the logo background rect, and draws the others", () => {
			// 5-module logo + 0.5 module padding: the background spans modules 9.5..15.5, so cells 9..15 intersect it
			const RASTER = renderWithoutLogo({ ...LOGO, paddingInModules: 0.5 });
			const isCovered = (row: number, column: number): boolean => row >= 9 && row <= 15 && column >= 9 && column <= 15;
			const DRAWN_COVERED = getCells(isCovered).filter(({ column, row }) => isCellDrawn(RASTER, row, column));
			const WRONG_OUTSIDE = getCells((row, column) => !isCovered(row, column)).filter(
				({ column, row }) => isCellDrawn(RASTER, row, column) !== (getModule(MATRIX, row, column) === 1),
			);

			expect(getCells(isCovered).some(({ column, row }) => getModule(MATRIX, row, column) === 1)).toBe(true);
			expect(DRAWN_COVERED).toEqual([]);
			expect(WRONG_OUTSIDE).toEqual([]);
		});

		it("draws every module under the logo when shouldRemoveModulesBehindLogo is false", () => {
			const RASTER = renderWithoutLogo({ ...LOGO, shouldRemoveModulesBehindLogo: false });
			const WRONG = getCells(() => true).filter(
				({ column, row }) => isCellDrawn(RASTER, row, column) !== (getModule(MATRIX, row, column) === 1),
			);

			expect(WRONG).toEqual([]);
		});

		it("never excavates the anchors, even under a full-size logo", () => {
			const RASTER = renderWithoutLogo({ ...LOGO, heightInPercent: 100, paddingInModules: 0, widthInPercent: 100 });

			ANCHOR_POSITIONS.forEach((position) => {
				const [ORIGIN_ROW, ORIGIN_COLUMN] = getFinderOrigin(MATRIX.size, position);

				// Outer ring, light ring, core center
				expect(isCellDrawn(RASTER, ORIGIN_ROW, ORIGIN_COLUMN), `${position} ring`).toBe(true);
				expect(isCellDrawn(RASTER, ORIGIN_ROW + 1, ORIGIN_COLUMN + 1), `${position} light ring`).toBe(false);
				expect(isCellDrawn(RASTER, ORIGIN_ROW + 3, ORIGIN_COLUMN + 3), `${position} core`).toBe(true);
			});

			expect(getCells(() => true).filter(({ column, row }) => isCellDrawn(RASTER, row, column))).toEqual([]);
		});
	});

	describe("warnings", () => {
		it.each(["L", "M", "Q", "H"] as const)("are empty without a logo (level %s)", (level) => {
			expect(render({}, MATRICES[level]).warnings).toEqual([]);
		});

		// Covered share of the 478 non-finder modules: 3×3 = 1.9%, 5×5 = 5.2%, 7×7 = 10.3%, 9×9 = 16.9%
		it.each([
			["L", 3, 5],
			["M", 5, 7],
			["Q", 7, 9],
			["H", 7, 9],
		] as const)(
			"level %s: no warning for a %i-module background, one for %i modules",
			(level, fittingSize, oversizedSize) => {
				expect(render({ logo: logoOfModules(fittingSize) }, MATRICES[level]).warnings).toEqual([]);
				expect(render({ logo: logoOfModules(oversizedSize) }, MATRICES[level]).warnings).toHaveLength(1);
			},
		);

		it("counts the logo padding in the covered area", () => {
			// 3-module logo + 1 module padding = 5×5 background = 5.2% > L 3.5%
			expect(render({ logo: logoOfModules(3) }, MATRICES.L).warnings).toEqual([]);
			expect(render({ logo: logoOfModules(3, 1) }, MATRICES.L).warnings).toHaveLength(1);
		});

		it("warns about the covered share whether or not the modules are excavated", () => {
			expect(
				render({ logo: { ...logoOfModules(9), shouldRemoveModulesBehindLogo: false } }, MATRICES.Q).warnings,
			).toHaveLength(1);
			expect(
				render({ logo: { ...logoOfModules(9), shouldRemoveModulesBehindLogo: true } }, MATRICES.Q).warnings,
			).toHaveLength(1);
		});

		it("adds a second warning when the logo rect overlaps a finder pattern", () => {
			const WARNINGS = render({ logo: logoOfModules(25) }, MATRICES.H).warnings;

			expect(WARNINGS).toHaveLength(2);
			expect(new Set(WARNINGS).size).toBe(2);
			WARNINGS.forEach((warning) => {
				expect(warning.trim().length).toBeGreaterThan(0);
			});
		});

		it("returns the warnings without logging them", () => {
			const SPIES = (["log", "info", "warn", "error", "debug"] as const).map((method) =>
				vi.spyOn(console, method).mockImplementation(() => undefined),
			);

			expect(render({ logo: logoOfModules(25) }, MATRICES.L).warnings.length).toBeGreaterThan(0);
			SPIES.forEach((spy) => {
				expect(spy).not.toHaveBeenCalled();
			});
		});
	});
});
