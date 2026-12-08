import type { QrMatrix } from "#lib/qrcode/encoder/encode.js";

import { createRequire } from "node:module";
import { readFileSync } from "node:fs";

import { Resvg } from "@resvg/resvg-wasm";
import { prepareZXingModule, readBarcodes } from "zxing-wasm/reader";

import { ensureResvg, rasterize } from "./render-svg.js";

// ─── Types ──────────────────────────────────────────────────────────────────────

/** An opaque RGBA image (4 bytes per pixel, row-major). */
interface RgbaImage {
	data: Uint8ClampedArray;
	height: number;
	width: number;
}

/** What a scanner reads back from a QR code. */
interface DecodedQr {
	/** Raw content bytes, compared exactly (no charset guessing). */
	bytes: Uint8Array;
	/** Mask pattern (0–7) read from the format information. */
	dataMask: number;
	/** `L`, `M`, `Q` or `H`, read from the format information. */
	ecLevel: string;
	/** Unused error correction, 0..1: the decoding margin left after the errors corrected. */
	unusedErrorCorrection: number;
	/** QR Code version (1–40) read from the symbol. */
	version: number;
}

interface DegradeOptions {
	/** Half-width of the box blur kernel in pixels (1 = 3×3); 0 disables the blur. */
	blurRadius: number;
	/** Each channel moves by a uniform deterministic offset in `[-noiseAmplitude, noiseAmplitude]`. */
	noiseAmplitude: number;
	rotationInDegrees: number;
	/** Seed of the noise generator: the same seed always yields the same image. */
	seed: number;
}

// ─── Constants ──────────────────────────────────────────────────────────────────

const WHITE_CHANNEL = 255;
const CHANNELS = 4;

// ─── Decoding ───────────────────────────────────────────────────────────────────

let zxingReady: Promise<unknown> | undefined;

/** Loads the ZXing reader WebAssembly from `node_modules` once per process (never fetched from the network). */
function ensureZxing(): Promise<unknown> {
	zxingReady ??= prepareZXingModule({
		fireImmediately: true,
		overrides: {
			wasmBinary: new Uint8Array(
				readFileSync(createRequire(import.meta.url).resolve("zxing-wasm/reader/zxing_reader.wasm")),
			).buffer,
		},
	});

	return zxingReady;
}

/**
 * Decodes the first valid QR code in the image with ZXing (`tryHarder`), or returns `undefined` when none is found.
 * Call `ensureZxing` first.
 */
async function decodeRgba(image: RgbaImage): Promise<DecodedQr | undefined> {
	const RESULTS = await readBarcodes(image as unknown as ImageData, { formats: ["QRCode"], tryHarder: true });
	const VALID = RESULTS.find((result) => result.isValid);

	if (VALID == null) return undefined;

	// ZXing's own key names, e.g. {"Version":"4","ECLevel":"M","DataMask":2,"UEC":1.00}
	const EXTRA = JSON.parse(VALID.extra) as Record<string, number | string | undefined>;

	return {
		bytes: VALID.bytes,
		dataMask: Number(EXTRA.DataMask ?? Number.NaN),
		ecLevel: String(EXTRA.ECLevel ?? ""),
		unusedErrorCorrection: Number(EXTRA.UEC ?? Number.NaN),
		version: Number(EXTRA.Version),
	};
}

// ─── Images ─────────────────────────────────────────────────────────────────────

/** Renders a matrix as black modules on white, `pixelsPerModule` px each, inside a `quietZoneInModules` margin. */
function matrixToRgba(matrix: QrMatrix, pixelsPerModule: number, quietZoneInModules: number): RgbaImage {
	const WIDTH = (matrix.size + quietZoneInModules * 2) * pixelsPerModule;
	const DATA = new Uint8ClampedArray(WIDTH * WIDTH * CHANNELS).fill(WHITE_CHANNEL);

	Array.from({ length: WIDTH * WIDTH }, (_, index) => index).forEach((pixelIndex) => {
		const ROW = Math.floor(Math.floor(pixelIndex / WIDTH) / pixelsPerModule) - quietZoneInModules;
		const COLUMN = Math.floor((pixelIndex % WIDTH) / pixelsPerModule) - quietZoneInModules;
		const IS_INSIDE = ROW >= 0 && COLUMN >= 0 && ROW < matrix.size && COLUMN < matrix.size;

		if (!IS_INSIDE || matrix.modules[ROW * matrix.size + COLUMN] !== 1) return;

		DATA.fill(0, pixelIndex * CHANNELS, pixelIndex * CHANNELS + 3);
	});

	return { data: DATA, height: WIDTH, width: WIDTH };
}

/** Rasterizes an SVG at `widthInPx` on an opaque white background. */
async function rasterizeSvg(svg: string, widthInPx: number): Promise<RgbaImage> {
	await ensureResvg();

	const RASTER = rasterize(svg, widthInPx);

	return { data: new Uint8ClampedArray(RASTER.pixels.buffer), height: RASTER.height, width: RASTER.width };
}

/** Surrounds the image with a white margin, like the page a printed or displayed code sits on. */
function addWhiteMargin(image: RgbaImage, marginInPx: number): RgbaImage {
	const WIDTH = image.width + marginInPx * 2;
	const HEIGHT = image.height + marginInPx * 2;
	const DATA = new Uint8ClampedArray(WIDTH * HEIGHT * CHANNELS).fill(WHITE_CHANNEL);

	Array.from({ length: image.height }, (_, row) => row).forEach((row) => {
		const SOURCE_START = row * image.width * CHANNELS;

		DATA.set(
			image.data.subarray(SOURCE_START, SOURCE_START + image.width * CHANNELS),

			((row + marginInPx) * WIDTH + marginInPx) * CHANNELS,
		);
	});

	return { data: DATA, height: HEIGHT, width: WIDTH };
}

/** Renders an SVG to a PNG `data:` URL with resvg (no network, no canvas). */
async function svgToPngDataUrl(svg: string, widthInPx: number): Promise<string> {
	await ensureResvg();

	const RESVG = new Resvg(svg, { fitTo: { mode: "width", value: widthInPx } });
	const IMAGE = RESVG.render();
	const PNG = IMAGE.asPng();

	IMAGE.free();
	RESVG.free();

	return `data:image/png;base64,${Buffer.from(PNG).toString("base64")}`;
}

// ─── Degradation ────────────────────────────────────────────────────────────────

/** Mulberry32: a small deterministic PRNG returning floats in [0, 1). */
function createRandom(seed: number): () => number {
	let state = seed >>> 0;

	return function nextRandom(): number {
		state = (state + 0x6d_2b_79_f5) >>> 0;

		let mixed = Math.imul(state ^ (state >>> 15), 1 | state);

		mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed);

		return ((mixed ^ (mixed >>> 14)) >>> 0) / 4_294_967_296;
	};
}

function getChannel(image: RgbaImage, pixelX: number, pixelY: number, channel: number): number {
	const IS_INSIDE = pixelX >= 0 && pixelY >= 0 && pixelX < image.width && pixelY < image.height;

	return IS_INSIDE ? image.data[(pixelY * image.width + pixelX) * CHANNELS + channel] : WHITE_CHANNEL;
}

/** Rotates around the center with bilinear sampling onto a white canvas large enough to hold every corner. */
function rotate(image: RgbaImage, rotationInDegrees: number): RgbaImage {
	const ANGLE = (rotationInDegrees * Math.PI) / 180;
	const COSINE = Math.cos(ANGLE);
	const SINE = Math.sin(ANGLE);
	const WIDTH = Math.ceil(Math.abs(image.width * COSINE) + Math.abs(image.height * SINE));
	const HEIGHT = Math.ceil(Math.abs(image.width * SINE) + Math.abs(image.height * COSINE));
	const DATA = new Uint8ClampedArray(WIDTH * HEIGHT * CHANNELS).fill(WHITE_CHANNEL);

	Array.from({ length: WIDTH * HEIGHT }, (_, index) => index).forEach((pixelIndex) => {
		const OFFSET_X = (pixelIndex % WIDTH) + 0.5 - WIDTH / 2;
		const OFFSET_Y = Math.floor(pixelIndex / WIDTH) + 0.5 - HEIGHT / 2;
		// Inverse rotation: where in the source this destination pixel comes from
		const SOURCE_X = OFFSET_X * COSINE + OFFSET_Y * SINE + image.width / 2 - 0.5;
		const SOURCE_Y = -OFFSET_X * SINE + OFFSET_Y * COSINE + image.height / 2 - 0.5;
		const LEFT = Math.floor(SOURCE_X);
		const TOP = Math.floor(SOURCE_Y);
		const WEIGHT_X = SOURCE_X - LEFT;
		const WEIGHT_Y = SOURCE_Y - TOP;

		[0, 1, 2].forEach((channel) => {
			const TOP_VALUE =
				getChannel(image, LEFT, TOP, channel) * (1 - WEIGHT_X) + getChannel(image, LEFT + 1, TOP, channel) * WEIGHT_X;
			const BOTTOM_VALUE =
				getChannel(image, LEFT, TOP + 1, channel) * (1 - WEIGHT_X) +
				getChannel(image, LEFT + 1, TOP + 1, channel) * WEIGHT_X;

			DATA[pixelIndex * CHANNELS + channel] = TOP_VALUE * (1 - WEIGHT_Y) + BOTTOM_VALUE * WEIGHT_Y;
		});
	});

	return { data: DATA, height: HEIGHT, width: WIDTH };
}

/** Box blur with a `(2 * radius + 1)²` kernel; out-of-image samples count as white. */
function boxBlur(image: RgbaImage, radius: number): RgbaImage {
	if (radius <= 0) return image;

	const DATA = new Uint8ClampedArray(image.data);
	const OFFSETS = Array.from({ length: radius * 2 + 1 }, (_, index) => index - radius);
	const KERNEL_AREA = OFFSETS.length * OFFSETS.length;

	Array.from({ length: image.width * image.height }, (_, index) => index).forEach((pixelIndex) => {
		const PIXEL_X = pixelIndex % image.width;
		const PIXEL_Y = Math.floor(pixelIndex / image.width);

		[0, 1, 2].forEach((channel) => {
			const SUM = OFFSETS.reduce(
				(rowSum, offsetY) =>
					rowSum +
					OFFSETS.reduce(
						(columnSum, offsetX) => columnSum + getChannel(image, PIXEL_X + offsetX, PIXEL_Y + offsetY, channel),
						0,
					),
				0,
			);

			DATA[pixelIndex * CHANNELS + channel] = SUM / KERNEL_AREA;
		});
	});

	return { data: DATA, height: image.height, width: image.width };
}

function addNoise(image: RgbaImage, noiseAmplitude: number, seed: number): RgbaImage {
	const NEXT_RANDOM = createRandom(seed);
	const DATA = image.data.map((value, index) =>
		index % CHANNELS === 3 ? value : value + Math.round((NEXT_RANDOM() * 2 - 1) * noiseAmplitude),
	);

	return { data: DATA, height: image.height, width: image.width };
}

/**
 * Simulates a camera capture: rotation (bilinear, on white), then box blur, then seeded noise. Deterministic: the
 * same image and options always yield the same output.
 */
function degrade(image: RgbaImage, options: DegradeOptions): RgbaImage {
	const ROTATED = options.rotationInDegrees === 0 ? image : rotate(image, options.rotationInDegrees);

	return addNoise(boxBlur(ROTATED, options.blurRadius), options.noiseAmplitude, options.seed);
}

export type { DecodedQr, DegradeOptions, RgbaImage };

export { addWhiteMargin, decodeRgba, degrade, ensureZxing, matrixToRgba, rasterizeSvg, svgToPngDataUrl };
