import type { BuildSuccess, QrCodeProps } from "$lib/qrcode/build.js";
import type { DegradeOptions, RgbaImage } from "$test-helpers/decode-qr.js";

import { readFileSync } from "node:fs";

import { beforeAll, describe, expect, it } from "vitest";

import { DEFAULT_QR_CODE_PROPS } from "$lib/index.js";
import { buildQrCode } from "$lib/qrcode/build.js";

import { addWhiteMargin, decodeRgba, degrade, ensureZxing, rasterizeSvg } from "$test-helpers/decode-qr.js";
import { ensureResvg } from "$test-helpers/render-svg.js";

import { BRAND_QR_CODE_PROPS } from "./brand-qr-code.js";

// ─── Fixtures ─────────────────────────────────────────────────────────────────

const BRAND_URL = "https://castlenine.io";
const UTF8_ENCODER = new TextEncoder();

// Same capture settings as `src/lib/qrcode/scannability.test.ts`
const CLEAN_PIXELS_PER_MODULE = 4;
const DEGRADED_PIXELS_PER_MODULE = 3;
// White page around the symbol, on top of the symbol's own `padding`
const QUIET_ZONE_IN_MODULES = 4;
// A phone-like capture: slightly tilted, slightly out of focus, sensor noise
const CAMERA_CAPTURE: Omit<DegradeOptions, "seed"> = { blurRadius: 1, noiseAmplitude: 40, rotationInDegrees: 3 };
const NOISE_SEEDS = [20_261_207, 1, 2, 3, 4, 5, 6, 7] as const;

// eslint-disable-next-line security/detect-non-literal-fs-filename -- fixed path of the committed favicon, no user input
const FAVICON_SVG = readFileSync(new URL("../../../static/favicon.svg", import.meta.url), "utf8");
// The favicon is scanned on its own, without assuming the symbol version: rasterized at twice its 256 px size
const FAVICON_WIDTH_IN_PX = 512;
const FAVICON_MARGIN_IN_PX = 32;

// ─── Helpers ──────────────────────────────────────────────────────────────────

function makeBrandProps(): QrCodeProps {
	return { ...DEFAULT_QR_CODE_PROPS, ...BRAND_QR_CODE_PROPS };
}

function buildBrand(): BuildSuccess {
	const RESULT = buildQrCode(makeBrandProps(), "");

	if (!RESULT.isSuccess) throw new Error(`buildQrCode failed: ${RESULT.errorMessage}`);

	return RESULT;
}

/** Builds the brand SVG, rasterizes it so one module spans `pixelsPerModule` px, and puts it on a white page. */
async function renderBrandPage(pixelsPerModule: number): Promise<RgbaImage> {
	const BUILD = buildBrand();
	// The SVG spans the symbol plus `padding` modules on each side
	const MODULES_ACROSS = BUILD.version * 4 + 17 + makeBrandProps().padding * 2;
	const RASTER = await rasterizeSvg(BUILD.svg, MODULES_ACROSS * pixelsPerModule);

	return addWhiteMargin(RASTER, QUIET_ZONE_IN_MODULES * pixelsPerModule);
}

// ─── Tests ────────────────────────────────────────────────────────────────────

beforeAll(async () => {
	await Promise.all([ensureResvg(), ensureZxing()]);
});

describe("BRAND_QR_CODE_PROPS", () => {
	it("builds a QR code with the library pipeline", () => {
		const RESULT = buildQrCode(makeBrandProps(), "");

		expect(RESULT.isSuccess).toBe(true);
	});

	it("renders no logo layer", () => {
		expect(buildBrand().svg).not.toContain("<image");
	});

	it("decodes to the brand URL under a clean capture", async () => {
		const DECODED = await decodeRgba(await renderBrandPage(CLEAN_PIXELS_PER_MODULE));

		expect(DECODED?.bytes).toEqual(UTF8_ENCODER.encode(BRAND_URL));
	});

	describe("degraded (3 px/module, 3° rotation, 3×3 blur, ±40 noise) on every noise seed", () => {
		let degradedPage: Promise<RgbaImage> | undefined;

		NOISE_SEEDS.forEach((seed) => {
			it(`seed ${seed} decodes to the brand URL`, async () => {
				degradedPage ??= renderBrandPage(DEGRADED_PIXELS_PER_MODULE);

				const DECODED = await decodeRgba(degrade(await degradedPage, { ...CAMERA_CAPTURE, seed }));

				expect(DECODED?.bytes).toEqual(UTF8_ENCODER.encode(BRAND_URL));
			});
		});
	});
});

describe("static/favicon.svg", () => {
	it("decodes to the brand URL under a clean capture", async () => {
		const RASTER = await rasterizeSvg(FAVICON_SVG, FAVICON_WIDTH_IN_PX);

		const DECODED = await decodeRgba(addWhiteMargin(RASTER, FAVICON_MARGIN_IN_PX));

		expect(DECODED?.bytes).toEqual(UTF8_ENCODER.encode(BRAND_URL));
	});
});
