import type { PackageVersion, PlaygroundQrCodeProps } from "./options.js";

import { DEFAULT_QR_CODE_PROPS } from "#lib/index.js";

import { PACKAGE_NAME } from "#shared/sample-values.js";

type PropName = keyof PlaygroundQrCodeProps;

/** Order of the props in the snippet: the order of the playground option groups. */
const PROP_ORDER = [
	"data",
	"title",
	"typeNumber",
	"errorCorrectionLevel",
	"shouldPrependUtf8Bom",
	"shape",
	"modulesShape",
	"anchorsOuterShape",
	"anchorsInnerShape",
	"color",
	"backgroundColor",
	"modulesColor",
	"anchorsOuterColor",
	"anchorsInnerColor",
	"gradient",
	"backgroundGradient",
	"anchorsColors",
	"logoPath",
	"logoInBase64",
	"logoSize",
	"logoPadding",
	"logoBackgroundColor",
	"shouldRemoveModulesBehindLogo",
	"shouldWaitForLogo",
	"size",
	"padding",
	"hasBackgroundRoundedEdges",
	"hasGappedModules",
	"isResponsive",
	"shouldGenerateDownloadUrl",
	"downloadUrlFileFormat",
] as const satisfies readonly PropName[];

/** Characters that cannot appear in a quoted Svelte attribute value without escaping. */
const UNSAFE_ATTRIBUTE_CHARACTERS_PATTERN = /["&{}\r\n]/;

/** Characters of a long `data:` URL kept in the snippet before it is abbreviated. */
const ABBREVIATED_DATA_URL_LENGTH = 48;

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value != null && !Array.isArray(value);
}

/**
 * Formats a list of already-formatted items as a multi-line block.
 * @param items - Formatted items.
 * @param brackets - Opening and closing bracket.
 * @param depth - Indentation depth of the opening line.
 * @returns The block.
 */
function formatBlock(items: readonly string[], brackets: readonly [string, string], depth: number): string {
	const ITEM_INDENT = "\t".repeat(depth + 1);

	return `${brackets[0]}\n${items.map((item) => `${ITEM_INDENT}${item},`).join("\n")}\n${"\t".repeat(depth)}${brackets[1]}`;
}

/**
 * Formats a value as a JavaScript literal; objects whose values are all primitives stay on one line.
 * @param value - Prop value (string, number, boolean, array or plain object).
 * @param depth - Indentation depth of the line the literal starts on.
 * @returns The literal.
 * @throws {Error} When the value is of an unsupported type.
 */
function formatLiteral(value: unknown, depth: number): string {
	if (typeof value === "string") return JSON.stringify(value);
	if (typeof value === "number" || typeof value === "boolean") return String(value);
	if (Array.isArray(value))
		return formatBlock(
			value.map((item) => formatLiteral(item, depth + 1)),
			["[", "]"],
			depth,
		);

	if (!isRecord(value)) throw new Error(`Code example: unsupported prop value "${String(value)}"`);

	const ENTRIES = Object.entries(value).filter(([, entryValue]) => entryValue != null);
	const IS_FLAT = ENTRIES.every(([, entryValue]) => typeof entryValue !== "object");

	if (IS_FLAT) {
		return `{ ${ENTRIES.map(([key, entryValue]) => `${key}: ${formatLiteral(entryValue, depth)}`).join(", ")} }`;
	}

	return formatBlock(
		ENTRIES.map(([key, entryValue]) => `${key}: ${formatLiteral(entryValue, depth + 1)}`),
		["{", "}"],
		depth,
	);
}

/**
 * Formats one prop as a Svelte attribute: strings quoted (or in braces when they need escaping), everything else in
 * braces.
 * @param name - Prop name.
 * @param value - Prop value.
 * @returns The attribute.
 */
function formatAttribute(name: string, value: unknown): string {
	if (typeof value === "string" && !UNSAFE_ATTRIBUTE_CHARACTERS_PATTERN.test(value)) return `${name}="${value}"`;

	return `${name}={${formatLiteral(value, 1)}}`;
}

/**
 * Tells whether a prop must appear in the snippet: set, and different from the component default. An empty string
 * counts as unset for a prop whose default is `undefined` (such as `title`).
 * @param name - Prop name.
 * @param props - QRCode props.
 * @returns Whether the prop differs from its default.
 */
function isChangedProp(name: PropName, props: PlaygroundQrCodeProps): boolean {
	const VALUE = props[name];
	const DEFAULT_VALUE: unknown = name === "data" ? undefined : DEFAULT_QR_CODE_PROPS[name];
	const IS_UNSET = VALUE == null || (VALUE === "" && DEFAULT_VALUE == null);

	return !IS_UNSET && VALUE !== DEFAULT_VALUE;
}

/**
 * Builds the download URL handling of the snippet: Svelte 3 / 4 syntax for v3, Svelte 5 runes for v4.
 * @param version - Package version the snippet targets.
 * @returns The script lines, without a leading blank line, and the last `<QRCode>` attribute.
 */
function buildDownloadUrlHandling(version: PackageVersion): { attribute: string; scriptLines: readonly string[] } {
	if (version === "v4") return { attribute: "bind:downloadUrl", scriptLines: ['\tlet downloadUrl = $state("");'] };

	return {
		attribute: "on:downloadUrlGenerated={handleDownloadUrlGenerated}",
		scriptLines: [
			'\tlet downloadUrl = "";',
			"",
			"\tfunction handleDownloadUrlGenerated(event) {",
			"\t\tdownloadUrl = event.detail.url;",
			"\t}",
		],
	};
}

/**
 * Builds a ready-to-paste Svelte snippet rendering `props`, listing only the non-default props: Svelte 3 / 4 syntax for
 * the v3 package, Svelte 5 runes for v4. A `logoInBase64` data URL is abbreviated into a constant, and download URL
 * handling is added when `shouldGenerateDownloadUrl` is on (an event handler for v3, `bind:downloadUrl` for v4).
 * @param props - QRCode props.
 * @param version - Package version the snippet targets.
 * @returns The snippet.
 */
function buildCodeExample(props: PlaygroundQrCodeProps, version: PackageVersion): string {
	const HAS_BASE64_LOGO = isChangedProp("logoInBase64", props);
	const ATTRIBUTES = PROP_ORDER.filter((name) => name === "data" || isChangedProp(name, props)).map((name) =>
		name === "logoInBase64" ? "logoInBase64={LOGO_IN_BASE64}" : formatAttribute(name, props[name]),
	);
	const SCRIPT_LINES = [`\timport QRCode from "${PACKAGE_NAME}";`];
	const MARKUP_LINES: string[] = [];

	if (HAS_BASE64_LOGO) {
		SCRIPT_LINES.push(
			"",
			"\t// Abbreviated: paste your complete data URL",
			`\tconst LOGO_IN_BASE64 = "${props.logoInBase64.slice(0, ABBREVIATED_DATA_URL_LENGTH)}…";`,
		);
	}

	if (props.shouldGenerateDownloadUrl) {
		const DOWNLOAD_URL_HANDLING = buildDownloadUrlHandling(version);

		ATTRIBUTES.push(DOWNLOAD_URL_HANDLING.attribute);
		SCRIPT_LINES.push("", ...DOWNLOAD_URL_HANDLING.scriptLines);
	}

	MARKUP_LINES.push(
		ATTRIBUTES.length === 1 ? `<QRCode ${ATTRIBUTES[0]} />` : `<QRCode\n\t${ATTRIBUTES.join("\n\t")} />`,
	);

	if (props.shouldGenerateDownloadUrl) {
		MARKUP_LINES.push(
			"",
			"{#if downloadUrl}",
			`\t<a href={downloadUrl} download="qr-code.${props.downloadUrlFileFormat}">Download the QR code</a>`,
			"{/if}",
		);
	}

	return ["<script>", ...SCRIPT_LINES, "</script>", "", ...MARKUP_LINES, ""].join("\n");
}

export { buildCodeExample };
