import type { PlaygroundOptions } from "./options.js";

import { afterEach, describe, expect, it, vi } from "vitest";

import { createDefaultOptions, MAX_DATA_LENGTH, MAX_TITLE_LENGTH } from "./options.js";
import { decodeOptionsHash, encodeOptionsHash } from "./share.js";

// ─── Helpers ──────────────────────────────────────────────────────────────────

/** Builds a hash the way a hand-crafted (untrusted) shared link would: `#` + unpadded base64url of `text`. */
function toHash(text: string): string {
	return `#${Buffer.from(text, "utf8").toString("base64url")}`;
}

/** Builds a hash from any JSON-serializable value. */
function toJsonHash(value: unknown): string {
	return toHash(JSON.stringify(value));
}

/** Decodes the JSON payload of a hash produced by `encodeOptionsHash`. */
function readPayload(hash: string): unknown {
	return JSON.parse(Buffer.from(hash.slice(1), "base64url").toString("utf8"));
}

/** Default options with `overrides` applied. */
function withDefaults(overrides: Partial<PlaygroundOptions>): PlaygroundOptions {
	return { ...createDefaultOptions(), ...overrides };
}

/** Decodes a hand-crafted hash and fails the test when nothing was restored. */
function decodeRequired(value: unknown): PlaygroundOptions {
	const RESULT = decodeOptionsHash(toJsonHash(value));

	if (RESULT == null) {
		throw new Error("expected restored options, got undefined");
	}

	return RESULT;
}

// ─── Fixtures ─────────────────────────────────────────────────────────────────

/** Representative non-default options covering every option family. */
function createCustomOptions(): PlaygroundOptions {
	const OPTIONS = createDefaultOptions();

	return {
		...OPTIONS,
		anchorsColors: {
			...OPTIONS.anchorsColors,
			topLeft: { inner: { isEnabled: true, value: "#112233" }, outer: { isEnabled: true, value: "#445566" } },
		},
		anchorsInnerColor: { isEnabled: true, value: "#aa0000" },
		anchorsInnerShape: "circle",
		anchorsOuterColor: { isEnabled: true, value: "#00aa00" },
		anchorsOuterShape: "rounded",
		backgroundColor: "#fafafa",
		backgroundGradient: {
			endColor: "#222222",
			isEnabled: true,
			rotationInDegrees: 90,
			startColor: "#eeeeee",
			type: "radial",
		},
		color: "#123456",
		data: "Custom data — été ✓",
		downloadUrlFileFormat: "png",
		errorCorrectionLevel: "Q",
		gradient: { endColor: "#0000ff", isEnabled: true, rotationInDegrees: 45, startColor: "#ff0000", type: "linear" },
		hasBackgroundRoundedEdges: !OPTIONS.hasBackgroundRoundedEdges,
		hasGappedModules: !OPTIONS.hasGappedModules,
		isResponsive: !OPTIONS.isResponsive,
		logoBackgroundColor: { isEnabled: true, value: "#ffeedd" },
		logoPadding: 3,
		logoSize: 25,
		logoSource: "base64",
		modulesColor: { isEnabled: true, value: "#0a0b0c" },
		modulesShape: "circle",
		packageVersion: "v3",
		padding: 4,
		shape: "leaf",
		shouldGenerateDownloadUrl: !OPTIONS.shouldGenerateDownloadUrl,
		shouldPrependUtf8Bom: !OPTIONS.shouldPrependUtf8Bom,
		shouldRemoveModulesBehindLogo: !OPTIONS.shouldRemoveModulesBehindLogo,
		shouldWaitForLogo: !OPTIONS.shouldWaitForLogo,
		size: 512,
		title: "Scan me 😀",
		typeNumber: 10,
	};
}

// ─── encodeOptionsHash ────────────────────────────────────────────────────────

describe("encodeOptionsHash", () => {
	it("should return an empty string when every option is at its default", () => {
		expect(encodeOptionsHash(createDefaultOptions())).toBe("");
	});

	it("should return # followed by unpadded base64url characters", () => {
		const HASH = encodeOptionsHash(createCustomOptions());

		expect(HASH).toMatch(/^#[A-Za-z0-9_-]+$/);
	});

	it("should store only the option that differs from the defaults", () => {
		const HASH = encodeOptionsHash(withDefaults({ title: "Only me" }));

		expect(readPayload(HASH)).toEqual({ title: "Only me" });
	});

	it("should store only the changed top-level option when a nested value differs", () => {
		const DEFAULTS = createDefaultOptions();
		const HASH = encodeOptionsHash(withDefaults({ gradient: { ...DEFAULTS.gradient, isEnabled: true } }));

		expect(Object.keys(readPayload(HASH) as object)).toEqual(["gradient"]);
	});

	it("should store several changed options and nothing else", () => {
		const HASH = encodeOptionsHash(withDefaults({ padding: 5, shape: "circle", size: 320 }));

		expect(Object.keys(readPayload(HASH) as object).sort()).toEqual(["padding", "shape", "size"]);
	});
});

// ─── decodeOptionsHash: round trip ────────────────────────────────────────────

describe("decodeOptionsHash round trip", () => {
	it("should restore every option of representative non-default options", () => {
		const OPTIONS = createCustomOptions();

		expect(decodeOptionsHash(encodeOptionsHash(OPTIONS))).toEqual(OPTIONS);
	});

	it("should accept the hash without its leading #", () => {
		const OPTIONS = withDefaults({ size: 128 });

		expect(decodeOptionsHash(encodeOptionsHash(OPTIONS).slice(1))).toEqual(OPTIONS);
	});

	it.each([
		["data", { data: "WIFI:T:WPA;S:Net;P:pass;;" }],
		["shape", { shape: "extra-rounded" }],
		["modulesShape", { modulesShape: "small-circle" }],
		["color", { color: "#abcdef" }],
		["logoSource path", { logoSource: "path" }],
		["downloadUrlFileFormat", { downloadUrlFileFormat: "webp" }],
		["errorCorrectionLevel", { errorCorrectionLevel: "H" }],
		["typeNumber", { typeNumber: 40 }],
	] as const)("should restore a single changed %s", (_, overrides) => {
		const OPTIONS = withDefaults(overrides);

		expect(decodeOptionsHash(encodeOptionsHash(OPTIONS))).toEqual(OPTIONS);
	});

	it("should restore per-eye colors of each anchor", () => {
		const DEFAULTS = createDefaultOptions();
		const OPTIONS = withDefaults({
			anchorsColors: {
				bottomLeft: { inner: { isEnabled: true, value: "#000001" }, outer: DEFAULTS.anchorsColors.bottomLeft.outer },
				topLeft: DEFAULTS.anchorsColors.topLeft,
				topRight: { inner: DEFAULTS.anchorsColors.topRight.inner, outer: { isEnabled: true, value: "#000002" } },
			},
		});

		expect(decodeOptionsHash(encodeOptionsHash(OPTIONS))).toEqual(OPTIONS);
	});

	it("should restore data of the maximum accepted length", () => {
		const OPTIONS = withDefaults({ data: "7".repeat(MAX_DATA_LENGTH) });

		expect(decodeOptionsHash(encodeOptionsHash(OPTIONS))?.data).toBe("7".repeat(MAX_DATA_LENGTH));
	});

	it("should return the defaults for a hash with no non-default option inside", () => {
		expect(decodeOptionsHash(toJsonHash({}))).toEqual(createDefaultOptions());
	});
});

// ─── decodeOptionsHash: untrusted input ───────────────────────────────────────

describe("decodeOptionsHash untrusted input", () => {
	afterEach(() => {
		delete (Object.prototype as Record<string, unknown>).polluted;
	});

	it.each([
		["empty string", ""],
		["lone #", "#"],
	])("should return undefined for an %s", (_, hash) => {
		expect(decodeOptionsHash(hash)).toBeUndefined();
	});

	it("should return undefined for an overlong hash, even when it holds valid options", () => {
		const HASH = toJsonHash({ data: "x".repeat(1_000_000) });

		expect(decodeOptionsHash(HASH)).toBeUndefined();
	});

	it.each([
		["non-base64url characters", "#%%%***!!!"],
		["base64 padding and symbols", "#ab+/cd=="],
		["base64url of invalid JSON", toHash("{not json")],
		["base64url of truncated JSON", toHash('{"title":"x"')],
		["base64url of invalid UTF-8", `#${Buffer.from([0xff, 0xfe, 0xfd]).toString("base64url")}`],
	])("should return undefined for %s", (_, hash) => {
		expect(decodeOptionsHash(hash)).toBeUndefined();
	});

	it.each([
		["a number", 42],
		["a string", "title"],
		["null", null],
		["an array", [{ title: "x" }]],
		["a boolean", true],
	])("should return undefined and warn for JSON that is %s", (_, value) => {
		const WARN_SPY = vi.spyOn(console, "warn").mockImplementation(() => undefined);

		const RESULT = decodeOptionsHash(toJsonHash(value));

		expect([RESULT, WARN_SPY.mock.calls.length, WARN_SPY.mock.calls[0]?.[0]]).toEqual([
			undefined,
			1,
			"Playground: ignored an unreadable shared link:",
		]);
	});

	it("should never throw on hostile strings", () => {
		const HOSTILE = ["#\u0000", "#\uD800", "##", `#${"A".repeat(5)}`, "#e30", "javascript:alert(1)", "#🙂"];

		expect(() => HOSTILE.map((hash) => decodeOptionsHash(hash))).not.toThrow();
	});

	it("should drop unknown keys and keep the valid ones", () => {
		const RESULT = decodeRequired({ isAdmin: true, notAnOption: "x", title: "Kept" });

		expect(RESULT).toEqual(withDefaults({ title: "Kept" }));
	});

	it("should return options with exactly the default keys", () => {
		const RESULT = decodeRequired({ extra: 1, size: 128 });

		expect(Object.keys(RESULT).sort()).toEqual(Object.keys(createDefaultOptions()).sort());
	});

	it.each([
		["size as a string", { size: "128" }],
		["isResponsive as a string", { isResponsive: "true" }],
		["hasGappedModules as a number", { hasGappedModules: 1 }],
		["title as a number", { title: 123 }],
		["data as an object", { data: { value: "x" } }],
		["color as a number", { color: 0x123456 }],
		["shape as an array", { shape: ["circle"] }],
		["gradient as a string", { gradient: "linear" }],
		["modulesColor as a string", { modulesColor: "#123456" }],
		["anchorsColors as null", { anchorsColors: null }],
	])("should drop a wrong type: %s", (_, value) => {
		expect(decodeRequired(value)).toEqual(createDefaultOptions());
	});

	it.each([
		["size below the minimum", { size: 56 }],
		["size above the maximum", { size: 1032 }],
		["size off-step", { size: 100 }],
		["size fractional", { size: 128.5 }],
		["padding negative", { padding: -1 }],
		["padding above the maximum", { padding: 11 }],
		["logoSize below the minimum", { logoSize: 4 }],
		["logoSize above the maximum", { logoSize: 41 }],
		["logoPadding above the maximum", { logoPadding: 6 }],
		["typeNumber above 40", { typeNumber: 41 }],
		["typeNumber negative", { typeNumber: -1 }],
		["typeNumber fractional", { typeNumber: 1.5 }],
	])("should drop an out-of-range or off-step number: %s", (_, value) => {
		expect(decodeRequired(value)).toEqual(createDefaultOptions());
	});

	it.each([
		["size minimum", { size: 64 }],
		["size maximum", { size: 1024 }],
		["padding minimum", { padding: 0 }],
		["padding maximum", { padding: 10 }],
		["logoSize minimum", { logoSize: 5 }],
		["logoSize maximum", { logoSize: 40 }],
		["logoPadding minimum", { logoPadding: 0 }],
		["logoPadding maximum", { logoPadding: 5 }],
		["typeNumber auto", { typeNumber: 0 }],
		["typeNumber maximum", { typeNumber: 40 }],
	] as const)("should keep a number at its boundary: %s", (_, value) => {
		expect(decodeRequired(value)).toEqual(withDefaults(value as Partial<PlaygroundOptions>));
	});

	it("should drop an off-step or out-of-range gradient rotation", () => {
		const DEFAULTS = createDefaultOptions();
		const OFF_STEP = decodeRequired({ gradient: { ...DEFAULTS.gradient, isEnabled: true, rotationInDegrees: 7 } });
		const TOO_LARGE = decodeRequired({ gradient: { ...DEFAULTS.gradient, isEnabled: true, rotationInDegrees: 365 } });

		expect([OFF_STEP.gradient.rotationInDegrees, TOO_LARGE.gradient.rotationInDegrees]).toEqual([
			DEFAULTS.gradient.rotationInDegrees,
			DEFAULTS.gradient.rotationInDegrees,
		]);
	});

	it("should keep a gradient rotation at its 360 degrees maximum", () => {
		const DEFAULTS = createDefaultOptions();
		const GRADIENT = { ...DEFAULTS.gradient, isEnabled: true, rotationInDegrees: 360 };

		expect(decodeRequired({ gradient: GRADIENT }).gradient).toEqual(GRADIENT);
	});

	it.each([
		["a named color", "red"],
		["a 3-digit hex color", "#fff"],
		["a 3-digit letter hex color", "#abc"],
		["an 8-digit hex color", "#12345678"],
		["a hex color without #", "123456"],
		["a non-hex digit", "#12345g"],
		["a CSS injection attempt", "#123456;background:url(x)"],
		["an rgb() color", "rgb(1, 2, 3)"],
	])("should drop %s as color", (_, color) => {
		expect(decodeRequired({ color }).color).toBe(createDefaultOptions().color);
	});

	it.each([
		["lowercase", "#abcdef"],
		["uppercase", "#ABCDEF"],
		["mixed case", "#AbCdEf"],
	])("should accept a %s hex color and store it lowercase", (_, color) => {
		const RESULT = decodeRequired({ color, modulesColor: { isEnabled: true, value: color } });

		expect([RESULT.color, RESULT.modulesColor.value]).toEqual(["#abcdef", "#abcdef"]);
	});

	it("should drop an invalid color inside an optional color control", () => {
		const RESULT = decodeRequired({ modulesColor: { isEnabled: true, value: "red" }, title: "Kept" });

		expect([RESULT.modulesColor.value, RESULT.title]).toEqual([createDefaultOptions().modulesColor.value, "Kept"]);
	});

	it("should drop an invalid gradient stop color without leaking it into the result", () => {
		const DEFAULTS = createDefaultOptions();
		const RESULT = decodeRequired({
			gradient: { ...DEFAULTS.gradient, isEnabled: true, startColor: "javascript:alert(1)" },
			padding: 2,
		});

		expect([RESULT.gradient.startColor, RESULT.padding]).toEqual([DEFAULTS.gradient.startColor, 2]);
	});

	it("should keep valid anchor layers when another anchor layer is invalid", () => {
		const DEFAULTS = createDefaultOptions();
		const RESULT = decodeRequired({
			anchorsColors: {
				topLeft: { inner: { isEnabled: true, value: "#010203" }, outer: { isEnabled: true, value: "nope" } },
			},
		});

		expect(RESULT.anchorsColors).toEqual({
			...DEFAULTS.anchorsColors,
			topLeft: { inner: { isEnabled: true, value: "#010203" }, outer: DEFAULTS.anchorsColors.topLeft.outer },
		});
	});

	it.each([
		["shape", { shape: "triangle" }],
		["modulesShape", { modulesShape: "hexagon" }],
		["anchorsOuterShape", { anchorsOuterShape: "star" }],
		["anchorsInnerShape", { anchorsInnerShape: "star" }],
		["errorCorrectionLevel lowercase", { errorCorrectionLevel: "h" }],
		["errorCorrectionLevel unknown", { errorCorrectionLevel: "X" }],
		["downloadUrlFileFormat", { downloadUrlFileFormat: "gif" }],
		["logoSource", { logoSource: "url" }],
	])("should drop an invalid choice: %s", (_, value) => {
		expect(decodeRequired(value)).toEqual(createDefaultOptions());
	});

	it("should drop an invalid gradient type", () => {
		const DEFAULTS = createDefaultOptions();
		const RESULT = decodeRequired({ gradient: { ...DEFAULTS.gradient, isEnabled: true, type: "conic" } });

		expect(RESULT.gradient.type).toBe(DEFAULTS.gradient.type);
	});

	it("should keep every valid field of a partly valid object", () => {
		const RESULT = decodeRequired({
			color: "blue",
			errorCorrectionLevel: "M",
			padding: 99,
			shape: "circle",
			size: 200,
			title: "Partly",
		});

		expect(RESULT).toEqual(withDefaults({ errorCorrectionLevel: "M", shape: "circle", size: 200, title: "Partly" }));
	});

	it("should not pollute Object.prototype through __proto__ or constructor keys", () => {
		const PAYLOAD = '{"__proto__":{"polluted":true},"constructor":{"prototype":{"polluted":true}},"title":"Safe"}';

		const RESULT = decodeOptionsHash(toHash(PAYLOAD));

		expect([({} as Record<string, unknown>).polluted, RESULT?.title]).toEqual([undefined, "Safe"]);
	});

	it("should not let __proto__ or constructor keys change the restored options", () => {
		const PAYLOAD = '{"__proto__":{"size":128,"polluted":true},"constructor":"x","padding":2}';

		const RESULT = decodeOptionsHash(toHash(PAYLOAD));

		expect(RESULT == null ? undefined : { ...RESULT, prototype: Object.getPrototypeOf(RESULT) }).toEqual({
			...withDefaults({ padding: 2 }),
			prototype: Object.prototype,
		});
	});
});

// ─── Package version ──────────────────────────────────────────────────────────

describe("share hash packageVersion", () => {
	it("should encode the defaults with packageVersion v4 to an empty hash", () => {
		expect(encodeOptionsHash(withDefaults({ packageVersion: "v4" }))).toBe("");
	});

	it("should leave packageVersion v4 out of a hash that stores other options", () => {
		const HASH = encodeOptionsHash(withDefaults({ packageVersion: "v4", title: "Only me" }));

		expect(readPayload(HASH)).toEqual({ title: "Only me" });
	});

	it("should encode packageVersion v3 alone to a non-empty hash that restores v3", () => {
		const OPTIONS = withDefaults({ packageVersion: "v3" });
		const HASH = encodeOptionsHash(OPTIONS);

		expect([HASH === "", readPayload(HASH), decodeOptionsHash(HASH)]).toEqual([
			false,
			{ packageVersion: "v3" },
			OPTIONS,
		]);
	});

	it("should restore v4 when the hash holds no packageVersion", () => {
		const RESULT = decodeRequired({ title: "No version" });

		expect([RESULT.packageVersion, RESULT.title]).toEqual(["v4", "No version"]);
	});

	it("should restore an explicit packageVersion v4", () => {
		expect(decodeRequired({ packageVersion: "v4", size: 128 })).toEqual(withDefaults({ size: 128 }));
	});

	it.each([
		["an uppercase variant", "V3"],
		["an uppercase v4 variant", "V4"],
		["a padded value", " v3"],
		["an unknown version", "v5"],
		["the npm dist-tag", "legacy"],
		["an empty string", ""],
		["a number", 3],
		["null", null],
		["an array", ["v3"]],
		["an object", { value: "v3" }],
	])("should restore v4 for %s and still restore the other options", (_, packageVersion) => {
		expect(decodeRequired({ packageVersion, size: 128, title: "Kept" })).toEqual(
			withDefaults({ packageVersion: "v4", size: 128, title: "Kept" }),
		);
	});

	it("should still decode a hash shared before the version selector existed", () => {
		const LEGACY_OPTIONS: Partial<PlaygroundOptions> = createCustomOptions();
		delete LEGACY_OPTIONS.packageVersion;

		expect(decodeRequired(LEGACY_OPTIONS)).toEqual({ ...LEGACY_OPTIONS, packageVersion: "v4" });
	});
});

// ─── decodeOptionsHash: title ─────────────────────────────────────────────────

describe("decodeOptionsHash title", () => {
	it("should restore a title of exactly the maximum length", () => {
		const TITLE = "t".repeat(MAX_TITLE_LENGTH);

		expect(decodeRequired({ title: TITLE }).title).toBe(TITLE);
	});

	it("should ignore a title one character over the maximum and still restore the other options", () => {
		const RESULT = decodeRequired({ size: 128, title: "t".repeat(MAX_TITLE_LENGTH + 1) });

		expect(RESULT).toEqual(withDefaults({ size: 128 }));
	});
});
