import type { PlaygroundOptions, PlaygroundQrCodeProps } from "./options.js";

import { describe, expect, it } from "vitest";

import { DEFAULT_QR_CODE_PROPS, DOWNLOAD_FILE_FORMATS } from "#lib/index.js";

import { LIGHTNING_LOGO_IN_BASE64, LIGHTNING_LOGO_PATH } from "#shared/sample-values.js";

import {
	ANCHOR_KEYS,
	buildQrCodeProps,
	createDefaultOptions,
	DATA_PRESETS,
	ERROR_CORRECTION_CHOICES,
	GRADIENT_TYPES,
	LOGO_SOURCES,
	MAX_DATA_LENGTH,
	MAX_TITLE_LENGTH,
	NUMBER_RANGES,
	PACKAGE_VERSION_LABELS,
	PACKAGE_VERSIONS,
} from "./options.js";

// ─── Helpers ──────────────────────────────────────────────────────────────────

/** Props derived from the default options with `overrides` applied. */
function propsWith(overrides: Partial<PlaygroundOptions>): PlaygroundQrCodeProps {
	return buildQrCodeProps({ ...createDefaultOptions(), ...overrides });
}

/** Non-default logo options; every value differs from the matching component default. */
const CUSTOM_LOGO_OPTIONS = {
	logoBackgroundColor: { isEnabled: true, value: "#123456" },
	logoPadding: 3,
	logoSize: 30,
	shouldRemoveModulesBehindLogo: false,
	shouldWaitForLogo: true,
} as const satisfies Partial<PlaygroundOptions>;

/** The logo-related props. */
function pickLogoProps(props: PlaygroundQrCodeProps): Partial<PlaygroundQrCodeProps> {
	return {
		logoBackgroundColor: props.logoBackgroundColor,
		logoInBase64: props.logoInBase64,
		logoPadding: props.logoPadding,
		logoPath: props.logoPath,
		logoSize: props.logoSize,
		shouldRemoveModulesBehindLogo: props.shouldRemoveModulesBehindLogo,
		shouldWaitForLogo: props.shouldWaitForLogo,
	};
}

/** The props driven by the optional color controls, in a fixed order. */
function pickOptionalColors(props: PlaygroundQrCodeProps): (string | undefined)[] {
	return [props.anchorsInnerColor, props.anchorsOuterColor, props.logoBackgroundColor, props.modulesColor];
}

// ─── Constants ────────────────────────────────────────────────────────────────

describe("playground constants", () => {
	it("should cap the title at the 512-character QRCode limit", () => {
		expect(MAX_TITLE_LENGTH).toBe(512);
	});

	it("should cap the data at the numeric capacity of version 40 at level L", () => {
		expect(MAX_DATA_LENGTH).toBe(7089);
	});

	it("should list the three anchors", () => {
		expect([...ANCHOR_KEYS].sort()).toEqual(["bottomLeft", "topLeft", "topRight"]);
	});

	it("should offer auto plus the four error-correction levels", () => {
		expect([...ERROR_CORRECTION_CHOICES].sort()).toEqual(["H", "L", "M", "Q", "auto"]);
	});

	it("should offer linear and radial gradients", () => {
		expect([...GRADIENT_TYPES].sort()).toEqual(["linear", "radial"]);
	});

	it("should offer no logo, a logo path, or a base64 logo", () => {
		expect([...LOGO_SOURCES].sort()).toEqual(["base64", "none", "path"]);
	});

	it("should offer v4 first, then v3", () => {
		expect([...PACKAGE_VERSIONS]).toEqual(["v4", "v3"]);
	});

	it("should label each package version with the Svelte versions it supports", () => {
		expect(PACKAGE_VERSION_LABELS).toEqual({ v3: "v3 (Svelte 3 / 4)", v4: "v4 (Svelte 5)" });
	});

	it("should give every data preset a label and data within the data limit", () => {
		const IS_VALID = DATA_PRESETS.every(
			(preset) => preset.label.length > 0 && preset.data.length > 0 && preset.data.length <= MAX_DATA_LENGTH,
		);

		expect([DATA_PRESETS.length > 0, IS_VALID]).toEqual([true, true]);
	});

	it("should give every numeric range a min below its max and a span that is a whole number of steps", () => {
		const INVALID_RANGES = Object.entries(NUMBER_RANGES)
			.filter(([, range]) => !(range.min < range.max && range.step > 0 && (range.max - range.min) % range.step === 0))
			.map(([name]) => name);

		expect(INVALID_RANGES).toEqual([]);
	});

	it("should keep every default numeric option inside its range and on its step", () => {
		const DEFAULTS = createDefaultOptions();
		const VALUES = {
			logoPadding: DEFAULTS.logoPadding,
			logoSize: DEFAULTS.logoSize,
			padding: DEFAULTS.padding,
			rotationInDegrees: DEFAULTS.gradient.rotationInDegrees,
			size: DEFAULTS.size,
			typeNumber: DEFAULTS.typeNumber,
		};

		const OUT_OF_RANGE = Object.entries(VALUES)
			.filter(([name, value]) => {
				const RANGE = NUMBER_RANGES[name as keyof typeof NUMBER_RANGES];

				return value < RANGE.min || value > RANGE.max || (value - RANGE.min) % RANGE.step !== 0;
			})
			.map(([name]) => name);

		expect(OUT_OF_RANGE).toEqual([]);
	});
});

// ─── createDefaultOptions ─────────────────────────────────────────────────────

describe("createDefaultOptions", () => {
	it("should return fresh nested objects on every call", () => {
		// Snapshot taken before any mutation, so shared nested objects cannot hide on both sides of the comparison
		const PRISTINE = JSON.stringify(createDefaultOptions());
		const FIRST = createDefaultOptions();

		FIRST.gradient.startColor = "#010101";
		FIRST.backgroundGradient.endColor = "#010102";
		FIRST.anchorsColors.topLeft.inner.value = "#020202";
		FIRST.anchorsColors.bottomLeft.outer.value = "#020203";
		FIRST.modulesColor.value = "#030303";
		FIRST.logoBackgroundColor.value = "#030304";

		expect(JSON.stringify(createDefaultOptions())).toBe(PRISTINE);
	});

	it("should start with every color control off and no gradient", () => {
		const DEFAULTS = createDefaultOptions();
		const ENABLED_FLAGS = [
			DEFAULTS.anchorsInnerColor.isEnabled,
			DEFAULTS.anchorsOuterColor.isEnabled,
			DEFAULTS.logoBackgroundColor.isEnabled,
			DEFAULTS.modulesColor.isEnabled,
			DEFAULTS.gradient.isEnabled,
			DEFAULTS.backgroundGradient.isEnabled,
			...ANCHOR_KEYS.flatMap((key) => [
				DEFAULTS.anchorsColors[key].inner.isEnabled,
				DEFAULTS.anchorsColors[key].outer.isEnabled,
			]),
		];

		expect(ENABLED_FLAGS.every((isEnabled) => !isEnabled)).toBe(true);
	});

	it("should start on the v4 package version", () => {
		expect(createDefaultOptions().packageVersion).toBe("v4");
	});

	it("should start with a non-empty data value within the data limit", () => {
		const { data } = createDefaultOptions();

		expect([data.length > 0, data.length <= MAX_DATA_LENGTH]).toEqual([true, true]);
	});

	it("should start with no title, automatic error correction, inherited layer shapes and no logo", () => {
		const DEFAULTS = createDefaultOptions();

		expect({
			anchorsInnerShape: DEFAULTS.anchorsInnerShape,
			anchorsOuterShape: DEFAULTS.anchorsOuterShape,
			errorCorrectionLevel: DEFAULTS.errorCorrectionLevel,
			logoSource: DEFAULTS.logoSource,
			modulesShape: DEFAULTS.modulesShape,
			title: DEFAULTS.title,
		}).toEqual({
			anchorsInnerShape: "inherit",
			anchorsOuterShape: "inherit",
			errorCorrectionLevel: "auto",
			logoSource: "none",
			modulesShape: "inherit",
			title: "",
		});
	});
});

// ─── buildQrCodeProps ─────────────────────────────────────────────────────────

describe("buildQrCodeProps", () => {
	it("should map the default options to the component default of every shared prop", () => {
		const PROPS = buildQrCodeProps(createDefaultOptions());
		const SHARED_KEYS = Object.keys(PROPS).filter((key) => key in DEFAULT_QR_CODE_PROPS);
		const MISMATCHES = SHARED_KEYS.filter(
			(key) =>
				JSON.stringify(PROPS[key as keyof PlaygroundQrCodeProps]) !==
				JSON.stringify(DEFAULT_QR_CODE_PROPS[key as keyof typeof DEFAULT_QR_CODE_PROPS]),
		);

		expect([SHARED_KEYS.length, MISMATCHES]).toEqual([Object.keys(PROPS).length - 1, []]);
	});

	it("should pass the data through unchanged", () => {
		expect(propsWith({ data: "Hello 🌍 & <world>" }).data).toBe("Hello 🌍 & <world>");
	});

	it("should map an empty title to undefined and keep a non-empty one", () => {
		expect([propsWith({ title: "" }).title, propsWith({ title: "My code" }).title]).toEqual([undefined, "My code"]);
	});

	it.each(["L", "M", "Q", "H"] as const)("should pass error-correction level %s through", (level) => {
		expect(propsWith({ errorCorrectionLevel: level }).errorCorrectionLevel).toBe(level);
	});

	it("should map the auto error-correction level to undefined", () => {
		expect(propsWith({ errorCorrectionLevel: "auto" }).errorCorrectionLevel).toBeUndefined();
	});

	it("should map inherit layer shapes to undefined and keep explicit ones", () => {
		const INHERITED = propsWith({
			anchorsInnerShape: "inherit",
			anchorsOuterShape: "inherit",
			modulesShape: "inherit",
		});

		const EXPLICIT = propsWith({
			anchorsInnerShape: "circle",
			anchorsOuterShape: "leaf",
			modulesShape: "small-square",
		});

		expect([
			[INHERITED.anchorsInnerShape, INHERITED.anchorsOuterShape, INHERITED.modulesShape],
			[EXPLICIT.anchorsInnerShape, EXPLICIT.anchorsOuterShape, EXPLICIT.modulesShape],
		]).toEqual([
			[undefined, undefined, undefined],
			["circle", "leaf", "small-square"],
		]);
	});

	it("should pass shape, sizes, colors and flags through", () => {
		const PROPS = propsWith({
			backgroundColor: "#eeeeee",
			color: "#111111",
			downloadUrlFileFormat: "jpg",
			hasBackgroundRoundedEdges: true,
			hasGappedModules: true,
			isResponsive: true,
			logoPadding: 3,
			logoSize: 30,
			logoSource: "path",
			padding: 6,
			shape: "circle",
			shouldGenerateDownloadUrl: true,
			shouldPrependUtf8Bom: true,
			shouldRemoveModulesBehindLogo: false,
			shouldWaitForLogo: true,
			size: 512,
			typeNumber: 12,
		});

		expect(PROPS).toMatchObject({
			backgroundColor: "#eeeeee",
			color: "#111111",
			downloadUrlFileFormat: "jpg",
			hasBackgroundRoundedEdges: true,
			hasGappedModules: true,
			isResponsive: true,
			logoPadding: 3,
			logoSize: 30,
			padding: 6,
			shape: "circle",
			shouldGenerateDownloadUrl: true,
			shouldPrependUtf8Bom: true,
			shouldRemoveModulesBehindLogo: false,
			shouldWaitForLogo: true,
			size: 512,
			typeNumber: 12,
		});
	});

	it("should map disabled optional colors to their defaults and enabled ones to their value", () => {
		const OFF = propsWith({
			anchorsInnerColor: { isEnabled: false, value: "#000011" },
			anchorsOuterColor: { isEnabled: false, value: "#000022" },
			logoBackgroundColor: { isEnabled: false, value: "#000033" },
			modulesColor: { isEnabled: false, value: "#000044" },
		});

		const ON = propsWith({
			anchorsInnerColor: { isEnabled: true, value: "#000011" },
			anchorsOuterColor: { isEnabled: true, value: "#000022" },
			logoBackgroundColor: { isEnabled: true, value: "#000033" },
			// The logo background color only applies while a logo is shown
			logoSource: "base64",
			modulesColor: { isEnabled: true, value: "#000044" },
		});

		expect([pickOptionalColors(OFF), pickOptionalColors(ON)]).toEqual([
			[undefined, undefined, "", undefined],
			["#000011", "#000022", "#000033", "#000044"],
		]);
	});

	it("should map a disabled gradient to undefined", () => {
		const DEFAULTS = createDefaultOptions();
		const PROPS = propsWith({
			backgroundGradient: { ...DEFAULTS.backgroundGradient, isEnabled: false, startColor: "#123123" },
			gradient: { ...DEFAULTS.gradient, isEnabled: false, startColor: "#123123" },
		});

		expect([PROPS.gradient, PROPS.backgroundGradient]).toEqual([undefined, undefined]);
	});

	it("should build a two-stop linear gradient from start to end color with its rotation", () => {
		const PROPS = propsWith({
			gradient: { endColor: "#0000ff", isEnabled: true, rotationInDegrees: 45, startColor: "#ff0000", type: "linear" },
		});

		expect({
			colors: PROPS.gradient?.colorStops.map((stop) => stop.color),
			offsets: PROPS.gradient?.colorStops.map((stop) => stop.offsetInPercent),
			rotationInDegrees: PROPS.gradient?.rotationInDegrees,
			type: PROPS.gradient?.type,
		}).toEqual({ colors: ["#ff0000", "#0000ff"], offsets: [0, 100], rotationInDegrees: 45, type: "linear" });
	});

	it("should build a radial background gradient that carries no rotation", () => {
		const PROPS = propsWith({
			backgroundGradient: {
				endColor: "#000000",
				isEnabled: true,
				rotationInDegrees: 90,
				startColor: "#ffffff",
				type: "radial",
			},
		});

		expect({
			colors: PROPS.backgroundGradient?.colorStops.map((stop) => stop.color),
			rotationInDegrees: PROPS.backgroundGradient?.rotationInDegrees,
			type: PROPS.backgroundGradient?.type,
		}).toEqual({ colors: ["#ffffff", "#000000"], rotationInDegrees: undefined, type: "radial" });
	});

	it("should map per-anchor colors to undefined when none is enabled", () => {
		expect(propsWith({}).anchorsColors).toBeUndefined();
	});

	it("should keep only the anchors with at least one enabled color", () => {
		const DEFAULTS = createDefaultOptions();
		const PROPS = propsWith({
			anchorsColors: {
				...DEFAULTS.anchorsColors,
				bottomLeft: { inner: { isEnabled: false, value: "#999999" }, outer: { isEnabled: true, value: "#00ff00" } },
				topLeft: { inner: { isEnabled: true, value: "#ff0000" }, outer: { isEnabled: false, value: "#888888" } },
			},
		});

		expect(PROPS.anchorsColors).toEqual({ bottomLeft: { outer: "#00ff00" }, topLeft: { inner: "#ff0000" } });
	});

	it("should map each logo source to the matching logo prop", () => {
		const NONE = propsWith({ logoSource: "none" });
		const PATH = propsWith({ logoSource: "path" });
		const BASE64 = propsWith({ logoSource: "base64" });

		expect([
			[NONE.logoPath, NONE.logoInBase64],
			[PATH.logoPath, PATH.logoInBase64],
			[BASE64.logoPath, BASE64.logoInBase64],
		]).toEqual([
			["", ""],
			[LIGHTNING_LOGO_PATH, ""],
			["", LIGHTNING_LOGO_IN_BASE64],
		]);
	});

	it("should use the component default of every logo prop when the logo source is none", () => {
		const PROPS = propsWith({ ...CUSTOM_LOGO_OPTIONS, logoSource: "none" });

		expect(pickLogoProps(PROPS)).toEqual({
			logoBackgroundColor: DEFAULT_QR_CODE_PROPS.logoBackgroundColor,
			logoInBase64: DEFAULT_QR_CODE_PROPS.logoInBase64,
			logoPadding: DEFAULT_QR_CODE_PROPS.logoPadding,
			logoPath: DEFAULT_QR_CODE_PROPS.logoPath,
			logoSize: DEFAULT_QR_CODE_PROPS.logoSize,
			shouldRemoveModulesBehindLogo: DEFAULT_QR_CODE_PROPS.shouldRemoveModulesBehindLogo,
			shouldWaitForLogo: DEFAULT_QR_CODE_PROPS.shouldWaitForLogo,
		});
	});

	it("should pass every logo option through with a logo path, waiting for the logo included", () => {
		const PROPS = propsWith({ ...CUSTOM_LOGO_OPTIONS, logoSource: "path" });

		expect(pickLogoProps(PROPS)).toEqual({
			logoBackgroundColor: "#123456",
			logoInBase64: "",
			logoPadding: 3,
			logoPath: LIGHTNING_LOGO_PATH,
			logoSize: 30,
			shouldRemoveModulesBehindLogo: false,
			shouldWaitForLogo: true,
		});
	});

	it("should pass the logo options through with a base64 logo but never wait for it", () => {
		const PROPS = propsWith({ ...CUSTOM_LOGO_OPTIONS, logoSource: "base64" });

		expect(pickLogoProps(PROPS)).toEqual({
			logoBackgroundColor: "#123456",
			logoInBase64: LIGHTNING_LOGO_IN_BASE64,
			logoPadding: 3,
			logoPath: "",
			logoSize: 30,
			shouldRemoveModulesBehindLogo: false,
			shouldWaitForLogo: false,
		});
	});

	it("should pass every supported download format through while the download URL is on", () => {
		const FORMATS = DOWNLOAD_FILE_FORMATS.map(
			(fileFormat) =>
				propsWith({ downloadUrlFileFormat: fileFormat, shouldGenerateDownloadUrl: true }).downloadUrlFileFormat,
		);

		expect(FORMATS).toEqual([...DOWNLOAD_FILE_FORMATS]);
	});
});
