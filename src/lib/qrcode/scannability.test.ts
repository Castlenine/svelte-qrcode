import type { BuildSuccess, QrCodeProps } from "./build.js";
import type { DecodedQr, DegradeOptions, RgbaImage } from "$test-helpers/decode-qr.js";
import type { ErrorCorrectionLevel } from "./types.js";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
	addWhiteMargin,
	decodeRgba,
	degrade,
	ensureZxing,
	rasterizeSvg,
	svgToPngDataUrl,
} from "$test-helpers/decode-qr.js";
import { ensureResvg } from "$test-helpers/render-svg.js";

import { ANCHORS_INNER_SHAPES, ANCHORS_OUTER_SHAPES, MODULES_SHAPES, SHAPES } from "./types.js";
import { DEFAULT_QR_CODE_PROPS } from "./defaults.js";
import { buildQrCode } from "./build.js";

// ─── Types ──────────────────────────────────────────────────────────────────────

interface ShapeCase {
	label: string;
	props: Partial<QrCodeProps>;
}

// ─── Fixtures ───────────────────────────────────────────────────────────────────

const DATA = "https://github.com/Castlenine/svelte-qrcode";
const UTF8_ENCODER = new TextEncoder();

const CLEAN_PIXELS_PER_MODULE = 4;
const DEGRADED_PIXELS_PER_MODULE = 3;
// White page around the symbol, on top of the symbol's own `padding`
const QUIET_ZONE_IN_MODULES = 4;
const MINIMUM_CLEAN_UNUSED_ERROR_CORRECTION = 0.5;
// 43 bytes exceed the version 3-M byte capacity (42) and fit version 4-M (62)
const EXPECTED_VERSION = 4;

// A phone-like capture: slightly tilted, slightly out of focus, sensor noise
const CAMERA_CAPTURE: Omit<DegradeOptions, "seed"> = { blurRadius: 1, noiseAmplitude: 40, rotationInDegrees: 3 };
// Every degraded case must decode under each of these noise patterns
const NOISE_SEEDS = [20_261_207, 1, 2, 3, 4, 5, 6, 7] as const;

const LOGO_COLOR_SVG =
	'<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32"><rect width="32" height="32" fill="#ff0000"/></svg>';
const SVG_LOGO_DATA_URL = `data:image/svg+xml;base64,${Buffer.from(LOGO_COLOR_SVG).toString("base64")}`;

const SHAPE_CASES: readonly ShapeCase[] = [
	...MODULES_SHAPES.flatMap((modulesShape) => [
		{ label: `modulesShape ${modulesShape}`, props: { modulesShape } },
		{ label: `modulesShape ${modulesShape} gapped`, props: { hasGappedModules: true, modulesShape } },
	]),
	// The circle frame is supported only around the circle core (see the anchor shape warnings)
	...ANCHORS_OUTER_SHAPES.map((anchorsOuterShape): ShapeCase =>
		anchorsOuterShape === "circle"
			? {
					label: "anchorsOuterShape circle + anchorsInnerShape circle",
					props: { anchorsInnerShape: "circle", anchorsOuterShape },
				}
			: { label: `anchorsOuterShape ${anchorsOuterShape}`, props: { anchorsOuterShape } },
	),
	...ANCHORS_INNER_SHAPES.map((anchorsInnerShape) => ({
		label: `anchorsInnerShape ${anchorsInnerShape}`,
		props: { anchorsInnerShape },
	})),
	...SHAPES.flatMap((shape) => [
		{ label: `shape ${shape}`, props: { shape } },
		{ label: `shape ${shape} gapped`, props: { hasGappedModules: true, shape } },
	]),
];

const COLOR_CASES: readonly ShapeCase[] = [
	{
		label: "linear foreground gradient",
		props: {
			gradient: {
				colorStops: [
					{ color: "#000000", offsetInPercent: 0 },
					{ color: "#5d15e0", offsetInPercent: 100 },
				],
				rotationInDegrees: 45,
				type: "linear",
			},
		},
	},
	{
		label: "radial foreground gradient",
		props: {
			gradient: {
				colorStops: [
					{ color: "#000000", offsetInPercent: 0 },
					{ color: "#5d15e0", offsetInPercent: 100 },
				],
				type: "radial",
			},
		},
	},
	{
		label: "linear background gradient",
		props: {
			backgroundGradient: {
				colorStops: [
					{ color: "#ffffff", offsetInPercent: 0 },
					{ color: "#dcefff", offsetInPercent: 100 },
				],
				rotationInDegrees: 90,
				type: "linear",
			},
		},
	},
	{
		label: "per-eye colors",
		props: {
			anchorsColors: {
				bottomLeft: { inner: "#0d47a1", outer: "#1b5e20" },
				topLeft: { inner: "#4a148c", outer: "#7f0000" },
				topRight: { inner: "#000000", outer: "#3e2723" },
			},
		},
	},
	{
		label: "dark modules on a light background",
		props: { backgroundColor: "#fff8e1", modulesColor: "#1a237e" },
	},
];

/** Byte-mode capacity (ISO/IEC 18004 Table 7) per version and level. */
const BYTE_CAPACITIES = [
	[1, "L", 17],
	[1, "H", 7],
	[10, "L", 271],
	[10, "H", 119],
	[25, "L", 1273],
	[25, "H", 535],
	[40, "L", 2953],
	[40, "H", 1273],
] as const;

/*
 * Cases that do not scan today, kept as `it.fails` (SUSPECTED DEFECT: shape geometry). Each turns red once the case
 * scans, so it can be moved back to the passing set. Clean entries are case labels; degraded entries are
 * `<label> (seed <seed>)`
 */
const KNOWN_CLEAN_FAILURES: ReadonlySet<string> = new Set([]);
const KNOWN_DEGRADED_FAILURES: ReadonlySet<string> = new Set([]);

// Measured decoding margin per case: "clean" and one entry per noise seed ("X" = not decoded)
const UEC_TABLE = new Map<string, Partial<Record<string, string>>>();
// Rasterized pages on their white margin, shared by every noise seed of a degraded case
const DEGRADED_PAGES = new Map<string, Promise<RgbaImage>>();

// ─── Helpers ────────────────────────────────────────────────────────────────────

function makeProps(overrides: Partial<QrCodeProps>): QrCodeProps {
	return { ...DEFAULT_QR_CODE_PROPS, data: DATA, id: undefined, title: undefined, ...overrides };
}

function build(props: QrCodeProps, logoDataUrl: string): BuildSuccess {
	const RESULT = buildQrCode(props, logoDataUrl);

	if (!RESULT.isSuccess) throw new Error(`buildQrCode failed: ${RESULT.errorMessage}`);

	return RESULT;
}

/** Builds the SVG, rasterizes it so one module spans `pixelsPerModule` px, and puts it on a white page. */
async function renderPage(options: {
	logoDataUrl?: string;
	pixelsPerModule: number;
	props: QrCodeProps;
}): Promise<RgbaImage> {
	const BUILD = build(options.props, options.logoDataUrl ?? "");
	// The SVG spans the symbol plus `padding` modules on each side
	const MODULES_ACROSS = BUILD.version * 4 + 17 + options.props.padding * 2;
	const RASTER = await rasterizeSvg(BUILD.svg, MODULES_ACROSS * options.pixelsPerModule);

	return addWhiteMargin(RASTER, QUIET_ZONE_IN_MODULES * options.pixelsPerModule);
}

async function scanClean(props: QrCodeProps, logoDataUrl?: string): Promise<DecodedQr | undefined> {
	return decodeRgba(await renderPage({ logoDataUrl, pixelsPerModule: CLEAN_PIXELS_PER_MODULE, props }));
}

/**
 * Degrades the page of a case like a camera capture with the given noise seed, then decodes it. The page is
 * rasterized once per `cacheKey` and reused by every seed.
 */
async function scanDegraded(options: {
	cacheKey: string;
	logoDataUrl?: string;
	props: QrCodeProps;
	seed: number;
}): Promise<DecodedQr | undefined> {
	const CACHED = DEGRADED_PAGES.get(options.cacheKey);
	const PAGE =
		CACHED ??
		renderPage({ logoDataUrl: options.logoDataUrl, pixelsPerModule: DEGRADED_PIXELS_PER_MODULE, props: options.props });

	if (CACHED == null) DEGRADED_PAGES.set(options.cacheKey, PAGE);

	return decodeRgba(degrade(await PAGE, { ...CAMERA_CAPTURE, seed: options.seed }));
}

/** Keeps the measured decoding margin for the report printed after the suite ("X" = no decode). */
function recordUnusedErrorCorrection(label: string, kind: string, decoded: DecodedQr | undefined): void {
	UEC_TABLE.set(label, {
		...UEC_TABLE.get(label),
		[kind]: decoded == null ? "X" : decoded.unusedErrorCorrection.toFixed(2),
	});
}

/** "decoded/total, min UEC" over the noise seeds of a case. */
function summarizeSeeds(entries: Partial<Record<string, string>>): string {
	const SEED_VALUES = NOISE_SEEDS.map((seed) => entries[`seed ${seed}`]).filter((value) => value != null);

	if (SEED_VALUES.length === 0) return "-";

	const DECODED = SEED_VALUES.filter((value) => value !== "X").map(Number);
	const FAILED_SEEDS = NOISE_SEEDS.filter((seed) => entries[`seed ${seed}`] === "X");
	const MINIMUM = DECODED.length === 0 ? "-" : Math.min(...DECODED).toFixed(2);

	return `${DECODED.length}/${SEED_VALUES.length}, min ${MINIMUM}${FAILED_SEEDS.length === 0 ? "" : `, failed seeds ${FAILED_SEEDS.join(" ")}`}`;
}

function makeData(length: number): string {
	return "abcdefghijklmnopqrstuvwxyz".repeat(Math.ceil(length / 26)).slice(0, length);
}

/**
 * Declares one test per noise seed: the degraded page of the case decodes to the exact data bytes. `props` may be a
 * function, read when the test runs (for values produced in `beforeAll`).
 */
function describeDegradedSeeds(options: {
	getLogoDataUrl?: () => string;
	label: string;
	props: Partial<QrCodeProps> | (() => Partial<QrCodeProps>);
}): void {
	NOISE_SEEDS.forEach((seed) => {
		const KEY = `${options.label} (seed ${seed})`;
		const IS_KNOWN_FAILURE = KNOWN_DEGRADED_FAILURES.has(KEY);
		const TEST = IS_KNOWN_FAILURE ? it.fails : it;

		TEST(`${IS_KNOWN_FAILURE ? "[SUSPECTED DEFECT] " : ""}${KEY} decodes`, async () => {
			const PROPS = typeof options.props === "function" ? options.props() : options.props;
			const DECODED = await scanDegraded({
				cacheKey: options.label,
				logoDataUrl: options.getLogoDataUrl?.(),
				props: makeProps(PROPS),
				seed,
			});

			recordUnusedErrorCorrection(options.label, `seed ${seed}`, DECODED);

			expect(DECODED?.bytes).toEqual(UTF8_ENCODER.encode(DATA));
		});
	});
}

// ─── Tests ──────────────────────────────────────────────────────────────────────

beforeAll(async () => {
	await Promise.all([ensureResvg(), ensureZxing()]);
});

afterAll(() => {
	if (UEC_TABLE.size === 0) return;

	const ROWS = [...UEC_TABLE.entries()].map(
		([label, entries]) => `${label} | ${entries.clean ?? "-"} | ${summarizeSeeds(entries)}`,
	);

	// Measured decoding margin per case ("X" = not decoded), to calibrate MINIMUM_CLEAN_UNUSED_ERROR_CORRECTION
	console.warn(
		["UEC (unused error correction) per case:", "case | clean | degraded (decoded/seeds, min UEC)", ...ROWS].join("\n"),
	);
});

describe("scannability of the rendered SVG (ZXing)", () => {
	describe("shapes, clean at 4 px/module", () => {
		SHAPE_CASES.forEach(({ label, props }) => {
			const IS_KNOWN_FAILURE = KNOWN_CLEAN_FAILURES.has(label);
			const TEST = IS_KNOWN_FAILURE ? it.fails : it;

			TEST(`${IS_KNOWN_FAILURE ? "[SUSPECTED DEFECT] " : ""}${label} decodes with a wide margin`, async () => {
				const DECODED = await scanClean(makeProps(props));

				recordUnusedErrorCorrection(label, "clean", DECODED);

				expect(DECODED?.bytes).toEqual(UTF8_ENCODER.encode(DATA));
				expect(DECODED?.ecLevel).toBe("M");
				expect(DECODED?.version).toBe(EXPECTED_VERSION);
				expect(DECODED?.unusedErrorCorrection).toBeGreaterThanOrEqual(MINIMUM_CLEAN_UNUSED_ERROR_CORRECTION);
			});
		});
	});

	describe("shapes, degraded (3 px/module, 3° rotation, 3×3 blur, ±40 noise) on every noise seed", () => {
		SHAPE_CASES.forEach(({ label, props }) => {
			describe(label, () => {
				describeDegradedSeeds({ label, props });
			});
		});
	});

	describe("colors", () => {
		it.each(COLOR_CASES.map((colorCase) => [colorCase.label, colorCase] as const))(
			"%s scans clean",
			async (_, colorCase) => {
				const CLEAN = await scanClean(makeProps(colorCase.props));

				expect(CLEAN?.bytes).toEqual(UTF8_ENCODER.encode(DATA));
			},
		);

		COLOR_CASES.forEach(({ label, props }) => {
			describe(`${label}, degraded`, () => {
				describeDegradedSeeds({ label: `color: ${label}`, props });
			});
		});
	});

	describe("logo", () => {
		let pngLogoDataUrl = "";

		beforeAll(async () => {
			pngLogoDataUrl = await svgToPngDataUrl(LOGO_COLOR_SVG, 32);
		});

		it.each([
			["PNG", () => pngLogoDataUrl],
			["SVG", () => SVG_LOGO_DATA_URL],
		])("fixture: resvg paints the embedded %s logo in the center of the symbol", async (_, getLogoDataUrl) => {
			const PROPS = makeProps({ logoInBase64: getLogoDataUrl() });
			const BUILD = build(PROPS, "");
			const RASTER = await rasterizeSvg(BUILD.svg, 400);
			const CENTER = (Math.floor(RASTER.height / 2) * RASTER.width + Math.floor(RASTER.width / 2)) * 4;

			expect([...RASTER.data.subarray(CENTER, CENTER + 3)]).toEqual([255, 0, 0]);
		});

		it.each([true, false])(
			"a PNG logo loaded from logoPath (shouldRemoveModulesBehindLogo %s) at the automatic level scans clean",
			async (shouldRemoveModulesBehindLogo) => {
				const CLEAN = await scanClean(
					makeProps({ logoPath: "/logo.png", shouldRemoveModulesBehindLogo }),
					pngLogoDataUrl,
				);

				expect(CLEAN?.bytes).toEqual(UTF8_ENCODER.encode(DATA));
				expect(CLEAN?.ecLevel).toBe("H");
			},
		);

		[true, false].forEach((shouldRemoveModulesBehindLogo) => {
			describe(`a PNG logo loaded from logoPath (shouldRemoveModulesBehindLogo ${shouldRemoveModulesBehindLogo}), degraded`, () => {
				describeDegradedSeeds({
					getLogoDataUrl: () => pngLogoDataUrl,
					label: `logo: PNG from logoPath, shouldRemoveModulesBehindLogo ${shouldRemoveModulesBehindLogo}`,
					props: { logoPath: "/logo.png", shouldRemoveModulesBehindLogo },
				});
			});
		});

		it.each([
			["PNG", true],
			["PNG", false],
			["SVG", true],
			["SVG", false],
		] as const)(
			"a %s logo (shouldRemoveModulesBehindLogo %s) at the automatic level scans clean",
			async (format, shouldRemoveModulesBehindLogo) => {
				const LOGO_DATA_URL = format === "PNG" ? pngLogoDataUrl : SVG_LOGO_DATA_URL;

				const CLEAN = await scanClean(makeProps({ logoInBase64: LOGO_DATA_URL, shouldRemoveModulesBehindLogo }));

				expect(CLEAN?.bytes).toEqual(UTF8_ENCODER.encode(DATA));
				expect(CLEAN?.ecLevel).toBe("H");
			},
		);

		(
			[
				["PNG", true],
				["PNG", false],
				["SVG", true],
				["SVG", false],
			] as const
		).forEach(([format, shouldRemoveModulesBehindLogo]) => {
			describe(`a ${format} logo (shouldRemoveModulesBehindLogo ${shouldRemoveModulesBehindLogo}), degraded`, () => {
				describeDegradedSeeds({
					label: `logo: ${format} in base64, shouldRemoveModulesBehindLogo ${shouldRemoveModulesBehindLogo}`,
					// Read lazily: the PNG data URL is produced in `beforeAll`
					props: () => ({
						logoInBase64: format === "PNG" ? pngLogoDataUrl : SVG_LOGO_DATA_URL,
						shouldRemoveModulesBehindLogo,
					}),
				});
			});
		});
	});

	describe("version spread", () => {
		it.each(BYTE_CAPACITIES)(
			"version %i at level %s (rounded, filled to capacity) scans clean",
			async (version, level: ErrorCorrectionLevel, capacity) => {
				const DATA_AT_CAPACITY = makeData(capacity);
				const PROPS = makeProps({ data: DATA_AT_CAPACITY, errorCorrectionLevel: level, shape: "rounded" });

				const DECODED = await scanClean(PROPS);

				expect(DECODED?.bytes).toEqual(UTF8_ENCODER.encode(DATA_AT_CAPACITY));
				expect(DECODED?.version).toBe(version);
				expect(DECODED?.ecLevel).toBe(level);
			},
		);
	});
});
