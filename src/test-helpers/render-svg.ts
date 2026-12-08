import type { AnchorFills, Fill, RenderOptions } from "#lib/qrcode/render/svg.js";
import type { AnchorPosition } from "#lib/qrcode/types.js";
import type { QrMatrix } from "#lib/qrcode/encoder/encode.js";

import { createRequire } from "node:module";
import { readFileSync } from "node:fs";

import { JSDOM } from "jsdom";
import { initWasm, Resvg } from "@resvg/resvg-wasm";

// ─── Types ──────────────────────────────────────────────────────────────────────

interface Raster {
	height: number;
	pixels: Uint8Array;
	width: number;
}

interface Rgb {
	blue: number;
	green: number;
	red: number;
}

// ─── Constants ──────────────────────────────────────────────────────────────────

const SVG_NAMESPACE = "http://www.w3.org/2000/svg";
const FINDER_SIZE_IN_MODULES = 7;
const DARK_THRESHOLD = 128;

const BLACK: Fill = { color: "#000000", type: "solid" };
const WHITE: Fill = { color: "#ffffff", type: "solid" };

const FINDER_PATTERN = [
	[1, 1, 1, 1, 1, 1, 1],
	[1, 0, 0, 0, 0, 0, 1],
	[1, 0, 1, 1, 1, 0, 1],
	[1, 0, 1, 1, 1, 0, 1],
	[1, 0, 1, 1, 1, 0, 1],
	[1, 0, 0, 0, 0, 0, 1],
	[1, 1, 1, 1, 1, 1, 1],
] as const;

// ─── Rasterization ──────────────────────────────────────────────────────────────

let resvgReady: Promise<void> | undefined;

/** Initializes the resvg WebAssembly module once per process (a second `initWasm` call throws). */
function ensureResvg(): Promise<void> {
	resvgReady ??= initWasm(readFileSync(createRequire(import.meta.url).resolve("@resvg/resvg-wasm/index_bg.wasm")));

	return resvgReady;
}

/** Rasterizes the SVG at `widthInPx` on a white background; call `ensureResvg` first. */
function rasterize(svg: string, widthInPx: number): Raster {
	const RESVG = new Resvg(svg, { background: "white", fitTo: { mode: "width", value: widthInPx } });
	const IMAGE = RESVG.render();
	const RASTER = { height: IMAGE.height, pixels: IMAGE.pixels.slice(), width: IMAGE.width };

	IMAGE.free();
	RESVG.free();

	return RASTER;
}

function getRgb(raster: Raster, x: number, y: number): Rgb {
	const OFFSET = (Math.floor(y) * raster.width + Math.floor(x)) * 4;

	return { blue: raster.pixels[OFFSET + 2], green: raster.pixels[OFFSET + 1], red: raster.pixels[OFFSET] };
}

/** `true` when the pixel containing (x, y) is closer to black than to white. */
function isDarkPixel(raster: Raster, x: number, y: number): boolean {
	const { blue, green, red } = getRgb(raster, x, y);

	return (red + green + blue) / 3 < DARK_THRESHOLD;
}

/** Lengths (in pixels) of the alternating dark/light runs along a horizontal or vertical pixel line. */
function getRuns(samples: readonly boolean[]): { isDark: boolean; length: number }[] {
	return samples.reduce<{ isDark: boolean; length: number }[]>((runs, isDark) => {
		const LAST = runs.at(-1);

		if (LAST?.isDark === isDark) {
			LAST.length += 1;

			return runs;
		}

		return [...runs, { isDark, length: 1 }];
	}, []);
}

// ─── Parsing ────────────────────────────────────────────────────────────────────

function parseSvg(svg: string): Document {
	const { DOMParser } = new JSDOM().window;

	return new DOMParser().parseFromString(svg, "image/svg+xml");
}

/** Removes the logo layer (background rect and image) so the module layer below it can be rasterized. */
function removeLogoLayer(svg: string): string {
	const DOCUMENT = parseSvg(svg);
	const { XMLSerializer } = new JSDOM().window;

	DOCUMENT.querySelectorAll(".svelte-qrcode-logo-background, .svelte-qrcode-logo").forEach((element) => {
		element.remove();
	});

	return new XMLSerializer().serializeToString(DOCUMENT);
}

// ─── Matrices ───────────────────────────────────────────────────────────────────

function isFinderCell(size: number, row: number, column: number): boolean {
	const IS_TOP = row < FINDER_SIZE_IN_MODULES;
	const IS_LEFT = column < FINDER_SIZE_IN_MODULES;
	const IS_BOTTOM = row >= size - FINDER_SIZE_IN_MODULES;
	const IS_RIGHT = column >= size - FINDER_SIZE_IN_MODULES;

	return (IS_TOP && IS_LEFT) || (IS_TOP && IS_RIGHT) || (IS_BOTTOM && IS_LEFT);
}

function getFinderOrigin(size: number, position: AnchorPosition): readonly [number, number] {
	if (position === "top-left") return [0, 0];
	if (position === "top-right") return [0, size - FINDER_SIZE_IN_MODULES];

	return [size - FINDER_SIZE_IN_MODULES, 0];
}

/**
 * Builds a version-1+ matrix by hand: the three finder patterns, plus the non-finder cells for which `isDark`
 * returns `true`. Every other cell is light.
 */
function makeMatrix(size: number, isDark: (row: number, column: number) => boolean): QrMatrix {
	const MODULES = new Uint8Array(size * size);

	Array.from({ length: size * size }, (_, index) => index).forEach((index) => {
		const ROW = Math.floor(index / size);
		const COLUMN = index % size;

		if (isFinderCell(size, ROW, COLUMN)) {
			const ORIGIN_ROW = ROW < FINDER_SIZE_IN_MODULES ? 0 : size - FINDER_SIZE_IN_MODULES;
			const ORIGIN_COLUMN = COLUMN < FINDER_SIZE_IN_MODULES ? 0 : size - FINDER_SIZE_IN_MODULES;

			MODULES[index] = FINDER_PATTERN[ROW - ORIGIN_ROW][COLUMN - ORIGIN_COLUMN];

			return;
		}

		MODULES[index] = isDark(ROW, COLUMN) ? 1 : 0;
	});

	return {
		errorCorrectionLevel: "M",
		maskPattern: 0,
		mode: "byte",
		modules: MODULES,
		size,
		version: (size - 17) / 4,
	};
}

function getModule(matrix: QrMatrix, row: number, column: number): number {
	return matrix.modules[row * matrix.size + column];
}

// ─── Options ────────────────────────────────────────────────────────────────────

function makeAnchorsFills(fills: AnchorFills): RenderOptions["anchorsFills"] {
	return { "bottom-left": fills, "top-left": fills, "top-right": fills };
}

/** Black-on-white, square everything, 200 × 200 px, padding 1, not responsive. */
function makeOptions(matrix: QrMatrix, overrides: Partial<RenderOptions> = {}): RenderOptions {
	return {
		anchorsFills: makeAnchorsFills({ inner: BLACK, outer: BLACK }),
		anchorsInnerShape: "square",
		anchorsOuterShape: "square",
		backgroundFill: WHITE,
		hasBackgroundRoundedEdges: false,
		hasGappedModules: false,
		height: 200,
		isResponsive: false,
		matrix,
		modulesFill: BLACK,
		modulesShape: "square",
		paddingInModules: 1,
		width: 200,
		...overrides,
	};
}

export type { Raster, Rgb };

export {
	BLACK,
	ensureResvg,
	FINDER_SIZE_IN_MODULES,
	getFinderOrigin,
	getModule,
	getRgb,
	getRuns,
	isDarkPixel,
	isFinderCell,
	makeAnchorsFills,
	makeMatrix,
	makeOptions,
	parseSvg,
	rasterize,
	removeLogoLayer,
	SVG_NAMESPACE,
	WHITE,
};
