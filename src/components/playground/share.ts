import type {
	AnchorLayer,
	GradientOptions,
	InheritableShape,
	NumberRange,
	OptionalColor,
	PlaygroundOptions,
} from "./options.js";
import type { TypeNumber } from "#lib/index.js";

import {
	ANCHORS_INNER_SHAPES,
	ANCHORS_OUTER_SHAPES,
	DOWNLOAD_FILE_FORMATS,
	MODULES_SHAPES,
	SHAPES,
} from "#lib/index.js";

import {
	createDefaultOptions,
	ERROR_CORRECTION_CHOICES,
	GRADIENT_TYPES,
	LOGO_SOURCES,
	MAX_DATA_LENGTH,
	MAX_TITLE_LENGTH,
	NUMBER_RANGES,
	PACKAGE_VERSIONS,
} from "./options.js";

/** Parses one untrusted value into a normalized option value, or `undefined` when it is invalid. */
type OptionParser<T> = (value: unknown) => T | undefined;

type OptionParsers = { readonly [K in keyof PlaygroundOptions]: OptionParser<PlaygroundOptions[K]> };

const HEX_COLOR_PATTERN = /^#[\da-f]{6}$/i;

/** Longest hash accepted when restoring a shared link; longer input is ignored unparsed. */
const MAX_HASH_LENGTH = 16_384;

const OPTION_PARSERS: OptionParsers = {
	anchorsColors: parseAnchorsColors,
	anchorsInnerColor: parseOptionalColor,
	anchorsInnerShape: createLayerShapeParser(ANCHORS_INNER_SHAPES),
	anchorsOuterColor: parseOptionalColor,
	anchorsOuterShape: createLayerShapeParser(ANCHORS_OUTER_SHAPES),
	backgroundColor: parseHexColor,
	backgroundGradient: parseGradient,
	color: parseHexColor,
	data: parseData,
	downloadUrlFileFormat: createChoiceParser(DOWNLOAD_FILE_FORMATS),
	errorCorrectionLevel: createChoiceParser(ERROR_CORRECTION_CHOICES),
	gradient: parseGradient,
	hasBackgroundRoundedEdges: parseBoolean,
	hasGappedModules: parseBoolean,
	isResponsive: parseBoolean,
	logoBackgroundColor: parseOptionalColor,
	logoPadding: createNumberParser(NUMBER_RANGES.logoPadding),
	logoSize: createNumberParser(NUMBER_RANGES.logoSize),
	logoSource: createChoiceParser(LOGO_SOURCES),
	modulesColor: parseOptionalColor,
	modulesShape: createLayerShapeParser(MODULES_SHAPES),
	packageVersion: createChoiceParser(PACKAGE_VERSIONS),
	padding: createNumberParser(NUMBER_RANGES.padding),
	shape: createChoiceParser(SHAPES),
	shouldGenerateDownloadUrl: parseBoolean,
	shouldPrependUtf8Bom: parseBoolean,
	shouldRemoveModulesBehindLogo: parseBoolean,
	shouldWaitForLogo: parseBoolean,
	size: createNumberParser(NUMBER_RANGES.size),
	title: parseTitle,
	typeNumber: parseTypeNumber,
};

const OPTION_KEYS = Object.keys(OPTION_PARSERS) as readonly (keyof PlaygroundOptions)[];

// ─── Primitive parsers ──────────────────────────────────────────────────────────

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value != null && !Array.isArray(value);
}

function parseBoolean(value: unknown): boolean | undefined {
	return typeof value === "boolean" ? value : undefined;
}

/**
 * Parses a six-digit hex color; `#rrggbb` and `#RRGGBB` (any letter case) are accepted and stored lowercase.
 * @param value - Untrusted value.
 * @returns The lowercase color, or `undefined` when it is not a six-digit hex color.
 */
function parseHexColor(value: unknown): string | undefined {
	return typeof value === "string" && HEX_COLOR_PATTERN.test(value) ? value.toLowerCase() : undefined;
}

function parseData(value: unknown): string | undefined {
	return typeof value === "string" && value.length <= MAX_DATA_LENGTH ? value : undefined;
}

function parseTitle(value: unknown): string | undefined {
	return typeof value === "string" && value.length <= MAX_TITLE_LENGTH ? value : undefined;
}

/**
 * Builds a parser accepting one of the listed strings.
 * @param choices - Accepted values.
 * @returns The parser.
 */
function createChoiceParser<T extends string>(choices: readonly T[]): OptionParser<T> {
	return (value) => choices.find((choice) => choice === value);
}

/**
 * Tells whether `value` is a multiple of `range.step` within `range`.
 * @param value - Untrusted value.
 * @param range - Accepted bounds and step.
 * @returns Whether the value is accepted.
 */
function isNumberInRange(value: unknown, range: NumberRange): value is number {
	if (typeof value !== "number" || value < range.min || value > range.max) return false;

	return Number.isInteger((value - range.min) / range.step);
}

/**
 * Builds a parser accepting the multiples of `range.step` within `range`.
 * @param range - Accepted bounds and step.
 * @returns The parser.
 */
function createNumberParser(range: NumberRange): OptionParser<number> {
	return (value) => (isNumberInRange(value, range) ? value : undefined);
}

/**
 * Builds a parser accepting a shape name or `"inherit"`.
 * @param shapes - Accepted shape names.
 * @returns The parser.
 */
function createLayerShapeParser<T extends string>(shapes: readonly T[]): OptionParser<InheritableShape<T>> {
	return createChoiceParser<InheritableShape<T>>(["inherit", ...shapes]);
}

function isTypeNumber(value: unknown): value is TypeNumber {
	return isNumberInRange(value, NUMBER_RANGES.typeNumber);
}

function parseTypeNumber(value: unknown): TypeNumber | undefined {
	return isTypeNumber(value) ? value : undefined;
}

// ─── Composite parsers ──────────────────────────────────────────────────────────

function parseOptionalColor(value: unknown): OptionalColor | undefined {
	if (!isRecord(value)) return undefined;

	const IS_ENABLED = parseBoolean(value.isEnabled);
	const COLOR = parseHexColor(value.value);

	return IS_ENABLED == null || COLOR == null ? undefined : { isEnabled: IS_ENABLED, value: COLOR };
}

function parseGradient(value: unknown): GradientOptions | undefined {
	if (!isRecord(value)) return undefined;

	const END_COLOR = parseHexColor(value.endColor);
	const IS_ENABLED = parseBoolean(value.isEnabled);
	const START_COLOR = parseHexColor(value.startColor);
	const TYPE = GRADIENT_TYPES.find((gradientType) => gradientType === value.type);

	if (END_COLOR == null || IS_ENABLED == null || START_COLOR == null || TYPE == null) {
		return undefined;
	}

	if (!isNumberInRange(value.rotationInDegrees, NUMBER_RANGES.rotationInDegrees)) return undefined;

	return {
		endColor: END_COLOR,
		isEnabled: IS_ENABLED,
		rotationInDegrees: value.rotationInDegrees,
		startColor: START_COLOR,
		type: TYPE,
	};
}

/**
 * Parses the colors of one anchor; a missing or invalid layer keeps its default.
 * @param value - Untrusted anchor colors.
 * @param defaults - Default colors of the anchor.
 * @returns The anchor colors.
 */
function parseAnchorColorOptions(
	value: unknown,
	defaults: Record<AnchorLayer, OptionalColor>,
): Record<AnchorLayer, OptionalColor> {
	const ANCHOR = isRecord(value) ? value : {};

	return {
		inner: parseOptionalColor(ANCHOR.inner) ?? defaults.inner,
		outer: parseOptionalColor(ANCHOR.outer) ?? defaults.outer,
	};
}

function parseAnchorsColors(value: unknown): PlaygroundOptions["anchorsColors"] | undefined {
	if (!isRecord(value)) return undefined;

	const DEFAULTS = createDefaultOptions().anchorsColors;

	return {
		bottomLeft: parseAnchorColorOptions(value.bottomLeft, DEFAULTS.bottomLeft),
		topLeft: parseAnchorColorOptions(value.topLeft, DEFAULTS.topLeft),
		topRight: parseAnchorColorOptions(value.topRight, DEFAULTS.topRight),
	};
}

// ─── Options ────────────────────────────────────────────────────────────────────

/**
 * Copies one option from `source` to `target` when its parser accepts it.
 * @param key - Option name.
 * @param source - Untrusted options.
 * @param target - Options being restored.
 */
function restoreOption<K extends keyof PlaygroundOptions>(
	key: K,
	source: Record<string, unknown>,
	target: PlaygroundOptions,
): void {
	const VALUE = OPTION_PARSERS[key](source[key]);

	if (VALUE != null) target[key] = VALUE;
}

/**
 * Merges untrusted options over the defaults; unknown keys and invalid values are ignored.
 * @param value - Untrusted options (typically parsed from a shared link).
 * @returns Complete, valid options.
 */
function parseOptions(value: unknown): PlaygroundOptions {
	const OPTIONS = createDefaultOptions();

	if (!isRecord(value)) return OPTIONS;

	OPTION_KEYS.forEach((key) => restoreOption(key, value, OPTIONS));

	return OPTIONS;
}

/**
 * Keeps the options that differ from the defaults.
 * @param options - Playground options.
 * @returns The non-default options, by name.
 */
function pickChangedOptions(options: PlaygroundOptions): Record<string, unknown> {
	const DEFAULT_OPTIONS = createDefaultOptions();
	const CHANGED_KEYS = OPTION_KEYS.filter(
		(key) => JSON.stringify(options[key]) !== JSON.stringify(DEFAULT_OPTIONS[key]),
	);

	return Object.fromEntries(CHANGED_KEYS.map((key) => [key, options[key]]));
}

// ─── Hash encoding ──────────────────────────────────────────────────────────────

/**
 * Encodes text as unpadded base64url (UTF-8).
 * @param text - Text to encode.
 * @returns The base64url string.
 */
function encodeBase64Url(text: string): string {
	const BINARY = Array.from(new TextEncoder().encode(text), (byte) => String.fromCharCode(byte)).join("");

	return btoa(BINARY).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

/**
 * Decodes unpadded base64url (UTF-8).
 * @param encoded - base64url string.
 * @returns The decoded text.
 * @throws {Error} When `encoded` is not valid base64url or not valid UTF-8.
 */
function decodeBase64Url(encoded: string): string {
	const BINARY = atob(encoded.replaceAll("-", "+").replaceAll("_", "/"));
	const BYTES = Uint8Array.from(BINARY, (character) => character.charCodeAt(0));

	return new TextDecoder("utf-8", { fatal: true }).decode(BYTES);
}

/**
 * Serializes the non-default options as a URL hash.
 * @param options - Playground options.
 * @returns `#<base64url JSON>`, or `""` when every option is at its default.
 */
function encodeOptionsHash(options: PlaygroundOptions): string {
	const CHANGED_OPTIONS = pickChangedOptions(options);

	return Object.keys(CHANGED_OPTIONS).length === 0 ? "" : `#${encodeBase64Url(JSON.stringify(CHANGED_OPTIONS))}`;
}

/**
 * Restores options from a URL hash produced by `encodeOptionsHash`; the hash is untrusted, so anything invalid is
 * ignored. A hash that does not decode to a JSON object (bad base64url, bad UTF-8, bad JSON, or a JSON number, string,
 * array, boolean or `null`) is unreadable: it logs a console warning.
 * @param hash - `location.hash`, with or without the leading `#`.
 * @returns The restored options, or `undefined` when the hash is empty, too long or unreadable.
 */
function decodeOptionsHash(hash: string): PlaygroundOptions | undefined {
	const ENCODED = hash.startsWith("#") ? hash.slice(1) : hash;

	if (ENCODED === "" || ENCODED.length > MAX_HASH_LENGTH) return undefined;

	try {
		const DECODED: unknown = JSON.parse(decodeBase64Url(ENCODED));

		if (!isRecord(DECODED)) throw new TypeError("the shared options are not a JSON object");

		return parseOptions(DECODED);
	} catch (error) {
		console.warn("Playground: ignored an unreadable shared link:", error);

		return undefined;
	}
}

export { decodeOptionsHash, encodeOptionsHash };
