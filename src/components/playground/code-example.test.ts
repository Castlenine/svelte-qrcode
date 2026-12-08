import type { PackageVersion, PlaygroundQrCodeProps } from "./options.js";

import { compile, parse } from "svelte/compiler";

import { describe, expect, it } from "vitest";

import { DEFAULT_QR_CODE_PROPS } from "#lib/index.js";

import { LIGHTNING_LOGO_IN_BASE64 } from "#shared/sample-values.js";

import { buildCodeExample } from "./code-example.js";
import { buildQrCodeProps, createDefaultOptions } from "./options.js";

// ─── Types ────────────────────────────────────────────────────────────────────

/** The subset of the ESTree literal expressions a snippet attribute may hold. */
interface ExpressionNode {
	elements?: ExpressionNode[];
	end: number;
	key?: ExpressionNode;
	name?: string;
	properties?: ExpressionNode[];
	start: number;
	type: string;
	value?: unknown;
}

/** The subset of the Svelte legacy template AST these tests walk. */
interface TemplateNode {
	attributes?: TemplateNode[];
	children?: TemplateNode[];
	data?: string;
	else?: TemplateNode;
	end: number;
	expression?: ExpressionNode;
	name?: string;
	start: number;
	type: string;
	value?: TemplateNode[] | true;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

const PACKAGE_IMPORT = 'import QRCode from "@castlenine/svelte-qrcode";';

/** Both package versions, written out so a change to the exported list cannot shrink the coverage. */
const VERSIONS: readonly PackageVersion[] = ["v3", "v4"];

/** Props equal to the component defaults, with `data` set. */
function defaultProps(overrides: Partial<PlaygroundQrCodeProps> = {}): PlaygroundQrCodeProps {
	return { ...buildQrCodeProps(createDefaultOptions()), data: "https://example.com", ...overrides };
}

/** Every template node of the snippet, depth first. */
function collectNodes(node: TemplateNode): TemplateNode[] {
	const CHILDREN = [...(node.children ?? []), ...(node.else == null ? [] : [node.else])];

	return [node, ...CHILDREN.flatMap((child) => collectNodes(child))];
}

/** Parses the snippet with the Svelte compiler and returns its nodes. */
function parseSnippet(snippet: string): TemplateNode[] {
	const ROOT: Record<string, unknown> = parse(snippet);

	return collectNodes(ROOT.html as TemplateNode);
}

/** The `<QRCode>` component node of the snippet. */
function findQrCode(snippet: string): TemplateNode {
	const NODE = parseSnippet(snippet).find((node) => node.type === "InlineComponent" && node.name === "QRCode");

	if (NODE == null) {
		throw new Error("no <QRCode> in the snippet");
	}

	return NODE;
}

/** Names of the plain attributes on `<QRCode>`. */
function attributeNames(snippet: string): string[] {
	return (findQrCode(snippet).attributes ?? [])
		.filter((attribute) => attribute.type === "Attribute")
		.map((attribute) => attribute.name ?? "");
}

/** Raw source text of every attribute and directive on `<QRCode>`, in source order. */
function attributeSources(snippet: string): string[] {
	return (findQrCode(snippet).attributes ?? []).map((attribute) => snippet.slice(attribute.start, attribute.end));
}

/** Evaluates a literal expression (string, number, boolean, array, plain object) parsed by the Svelte compiler. */
function evaluateLiteral(node: ExpressionNode): unknown {
	if (node.type === "Literal") return node.value;
	if (node.type === "ArrayExpression") return (node.elements ?? []).map((element) => evaluateLiteral(element));

	if (node.type !== "ObjectExpression") throw new Error(`not a literal: ${node.type}`);

	return Object.fromEntries(
		(node.properties ?? []).map((property) => {
			if (property.key == null || property.value == null) throw new Error("unsupported property");

			const KEY = property.key.type === "Identifier" ? property.key.name : String(property.key.value);

			return [KEY, evaluateLiteral(property.value as ExpressionNode)];
		}),
	);
}

/**
 * Evaluates the value of one `<QRCode>` attribute the way Svelte reads it: decoded text for a quoted value, the
 * literal expression for a braced one.
 */
function attributeValue(snippet: string, name: string): unknown {
	const ATTRIBUTE = (findQrCode(snippet).attributes ?? []).find(
		(candidate) => candidate.type === "Attribute" && candidate.name === name,
	);

	if (ATTRIBUTE == null || ATTRIBUTE.value === true || ATTRIBUTE.value == null) {
		throw new Error(`no valued attribute ${name}`);
	}

	if (ATTRIBUTE.value.length === 1 && ATTRIBUTE.value[0].type === "MustacheTag" && ATTRIBUTE.value[0].expression) {
		return evaluateLiteral(ATTRIBUTE.value[0].expression);
	}

	return ATTRIBUTE.value.map((part) => part.data ?? "").join("");
}

/** Raw source text of one `<QRCode>` attribute. */
function attributeSource(snippet: string, name: string): string {
	const ATTRIBUTE = (findQrCode(snippet).attributes ?? []).find((candidate) => candidate.name === name);

	return ATTRIBUTE == null ? "" : snippet.slice(ATTRIBUTE.start, ATTRIBUTE.end);
}

/** The `<script>` block of the snippet, opening tag included. */
function scriptOf(snippet: string): string {
	return snippet.slice(snippet.indexOf("<script"), snippet.indexOf("</script>"));
}

/** Everything after the `<script>` block: the markup. */
function markupOf(snippet: string): string {
	return snippet.slice(snippet.indexOf("</script>"));
}

/** Non-empty trimmed lines of a text. */
function contentLines(text: string): string[] {
	return text
		.split("\n")
		.map((line) => line.trim())
		.filter((line) => line.length > 0);
}

/** Script lines with the v3 download handler function (single- or multi-line) left out. */
function linesWithoutHandler(script: string): string[] {
	const LINES = contentLines(script);
	const START = LINES.findIndex((line) => line.startsWith("function handleDownloadUrlGenerated"));

	if (START === -1) return LINES;

	const END = LINES.findIndex((line, index) => index >= START && line.endsWith("}"));

	return [...LINES.slice(0, START), ...LINES.slice(END + 1)];
}

/**
 * Compiles the snippet the way a consumer of that package version would: v3 as a Svelte 4 (legacy mode) component,
 * v4 as a Svelte 5 runes component. Throws on invalid syntax.
 */
function compileSnippet(snippet: string, version: PackageVersion): void {
	compile(snippet, { generate: "client", runes: version === "v4" });
}

// ─── Structure ────────────────────────────────────────────────────────────────

describe.each(VERSIONS)("buildCodeExample structure (%s)", (version) => {
	it(`should compile as a ${version === "v3" ? "legacy-mode" : "runes-mode"} component`, () => {
		expect(() => compileSnippet(buildCodeExample(defaultProps(), version), version)).not.toThrow();
	});

	it("should import the component from the published package inside a script block", () => {
		const SNIPPET = buildCodeExample(defaultProps(), version);

		expect([SNIPPET.includes("<script"), scriptOf(SNIPPET).includes(PACKAGE_IMPORT)]).toEqual([true, true]);
	});

	it("should render a <QRCode> with the data", () => {
		expect(attributeValue(buildCodeExample(defaultProps(), version), "data")).toBe("https://example.com");
	});
});

// ─── Props ────────────────────────────────────────────────────────────────────

describe.each(VERSIONS)("buildCodeExample props (%s)", (version) => {
	it("should list no prop other than data when every prop is at its default", () => {
		expect(attributeNames(buildCodeExample(defaultProps(), version))).toEqual(["data"]);
	});

	it("should list exactly the props that differ from the defaults", () => {
		const SNIPPET = buildCodeExample(defaultProps({ color: "#ff0000", isResponsive: true, size: 512 }), version);

		expect(attributeNames(SNIPPET).sort()).toEqual(["color", "data", "isResponsive", "size"]);
	});

	it("should quote a plain string prop", () => {
		expect(attributeSource(buildCodeExample(defaultProps({ shape: "circle" }), version), "shape")).toBe(
			'shape="circle"',
		);
	});

	it("should put a number prop in braces", () => {
		expect(attributeSource(buildCodeExample(defaultProps({ size: 512 }), version), "size")).toBe("size={512}");
	});

	it("should put boolean props in braces, including a default-true prop switched off", () => {
		const SNIPPET = buildCodeExample(
			defaultProps({ isResponsive: true, shouldRemoveModulesBehindLogo: false }),
			version,
		);

		expect([
			attributeSource(SNIPPET, "isResponsive"),
			attributeSource(SNIPPET, "shouldRemoveModulesBehindLogo"),
		]).toEqual(["isResponsive={true}", "shouldRemoveModulesBehindLogo={false}"]);
	});

	it("should emit a non-default number of zero", () => {
		const SNIPPET = buildCodeExample(defaultProps({ padding: 0 }), version);

		expect(attributeValue(SNIPPET, "padding")).toBe(0);
	});

	it("should pretty-print an object prop over several lines with the same value", () => {
		const GRADIENT = {
			colorStops: [
				{ color: "#ff0000", offsetInPercent: 0 },
				{ color: "#0000ff", offsetInPercent: 100 },
			],
			rotationInDegrees: 45,
			type: "linear",
		} as const;
		const SNIPPET = buildCodeExample(defaultProps({ gradient: GRADIENT }), version);
		// Pretty-printed: sibling keys of a nested object never share a line
		const LINES_WITH_SIBLING_KEYS = attributeSource(SNIPPET, "gradient")
			.split("\n")
			.filter((line) => ["colorStops", "rotationInDegrees", "type"].filter((key) => line.includes(key)).length > 1);

		expect([attributeValue(SNIPPET, "gradient"), LINES_WITH_SIBLING_KEYS]).toEqual([GRADIENT, []]);
		expect(() => compileSnippet(SNIPPET, version)).not.toThrow();
	});

	it("should emit nested per-anchor colors with the same value", () => {
		const ANCHORS_COLORS = { bottomLeft: { outer: "#00ff00" }, topLeft: { inner: "#ff0000", outer: "#0000ff" } };

		expect(
			attributeValue(buildCodeExample(defaultProps({ anchorsColors: ANCHORS_COLORS }), version), "anchorsColors"),
		).toEqual(ANCHORS_COLORS);
	});

	it("should leave out an undefined title", () => {
		expect(attributeNames(buildCodeExample(defaultProps({ title: undefined }), version))).toEqual(["data"]);
	});

	it("should leave out an empty title", () => {
		expect(attributeNames(buildCodeExample(defaultProps({ title: "" }), version))).toEqual(["data"]);
	});

	it("should leave out an empty string for another prop whose default is undefined", () => {
		expect(attributeNames(buildCodeExample(defaultProps({ modulesColor: "" }), version))).toEqual(["data"]);
	});

	it("should show no logo prop when the logo source is none, whatever the logo options hold", () => {
		const PROPS = buildQrCodeProps({
			...createDefaultOptions(),
			logoBackgroundColor: { isEnabled: true, value: "#123456" },
			logoPadding: 3,
			logoSize: 30,
			logoSource: "none",
			shouldRemoveModulesBehindLogo: false,
			shouldWaitForLogo: true,
		});

		expect(attributeNames(buildCodeExample({ ...PROPS, data: "x" }, version))).toEqual(["data"]);
	});

	it("should include a non-empty title", () => {
		expect(attributeValue(buildCodeExample(defaultProps({ title: "My QR code" }), version), "title")).toBe(
			"My QR code",
		);
	});

	it("should never emit a prop whose value equals the component default", () => {
		const SNIPPET = buildCodeExample(defaultProps({ ...DEFAULT_QR_CODE_PROPS, data: "x" }), version);

		expect(attributeNames(SNIPPET)).toEqual(["data"]);
	});
});

// ─── Escaping ─────────────────────────────────────────────────────────────────

describe.each(VERSIONS)("buildCodeExample escaping (%s)", (version) => {
	it.each([
		["a double quote", 'He said "hi"'],
		["braces", "{x} and {#if y}"],
		["an ampersand entity", "Tom &amp; Jerry & co"],
		["a newline", "line one\nline two"],
		["a backslash and a backtick", "C:\\path `tick` ${x}"],
		["markup", "<script>alert(1)</script>"],
		["every special character at once", '"{&\n}<>\\'],
	])("should keep a data string with %s a valid attribute of the same value", (_, data) => {
		const SNIPPET = buildCodeExample(defaultProps({ data }), version);

		expect(() => compileSnippet(SNIPPET, version)).not.toThrow();
		expect(attributeValue(SNIPPET, "data")).toBe(data);
	});

	it("should keep a title with special characters a valid attribute of the same value", () => {
		const TITLE = 'A "quoted" {title} & more';
		const SNIPPET = buildCodeExample(defaultProps({ title: TITLE }), version);

		expect(attributeValue(SNIPPET, "title")).toBe(TITLE);
	});
});

// ─── Logo ─────────────────────────────────────────────────────────────────────

describe.each(VERSIONS)("buildCodeExample logo (%s)", (version) => {
	it("should abbreviate a long base64 logo with a comment instead of pasting it whole", () => {
		const SNIPPET = buildCodeExample(defaultProps({ logoInBase64: LIGHTNING_LOGO_IN_BASE64 }), version);

		expect({
			// A comment line of its own, so a `//` inside a URL string cannot satisfy it
			hasComment: /^\s*(\/\/|\/\*)/m.test(scriptOf(SNIPPET)),
			hasLogoProp: attributeNames(SNIPPET).includes("logoInBase64"),
			hasPrefix: SNIPPET.includes(LIGHTNING_LOGO_IN_BASE64.slice(0, 20)),
			isFullValueInlined: SNIPPET.includes(LIGHTNING_LOGO_IN_BASE64),
		}).toEqual({ hasComment: true, hasLogoProp: true, hasPrefix: true, isFullValueInlined: false });
	});

	it("should still compile with an abbreviated base64 logo", () => {
		expect(() =>
			compileSnippet(buildCodeExample(defaultProps({ logoInBase64: LIGHTNING_LOGO_IN_BASE64 }), version), version),
		).not.toThrow();
	});

	it("should quote a logo path", () => {
		expect(attributeValue(buildCodeExample(defaultProps({ logoPath: "/logo.svg" }), version), "logoPath")).toBe(
			"/logo.svg",
		);
	});
});

// ─── Download URL: shared ─────────────────────────────────────────────────────

describe.each(VERSIONS)("buildCodeExample download URL (%s)", (version) => {
	it("should add no download handling when the download URL is off", () => {
		const SNIPPET = buildCodeExample(defaultProps(), version);

		expect([SNIPPET.includes("downloadUrl"), SNIPPET.includes("{#if")]).toEqual([false, false]);
	});

	it("should enable the download URL prop", () => {
		const SNIPPET = buildCodeExample(defaultProps({ shouldGenerateDownloadUrl: true }), version);

		expect(attributeValue(SNIPPET, "shouldGenerateDownloadUrl")).toBe(true);
	});

	it("should render a link inside an {#if downloadUrl} block", () => {
		const SNIPPET = buildCodeExample(defaultProps({ shouldGenerateDownloadUrl: true }), version);
		const IF_BLOCK = parseSnippet(SNIPPET).find(
			(node) =>
				node.type === "IfBlock" &&
				node.expression != null &&
				SNIPPET.slice(node.expression.start, node.expression.end) === "downloadUrl",
		);
		const LINK = IF_BLOCK == null ? undefined : collectNodes(IF_BLOCK).find((node) => node.name === "a");

		expect(LINK?.type).toBe("Element");
	});

	it("should compile with download handling and a non-default format", () => {
		const SNIPPET = buildCodeExample(
			defaultProps({ downloadUrlFileFormat: "png", shouldGenerateDownloadUrl: true }),
			version,
		);

		expect(() => compileSnippet(SNIPPET, version)).not.toThrow();
		expect(attributeValue(SNIPPET, "downloadUrlFileFormat")).toBe("png");
	});
});

// ─── Download URL: v3 (Svelte 3 / 4) ──────────────────────────────────────────

describe("buildCodeExample download URL (v3)", () => {
	const SNIPPET = buildCodeExample(defaultProps({ shouldGenerateDownloadUrl: true }), "v3");

	it("should declare plain download URL state and a handler assigning event.detail.url", () => {
		const SCRIPT = scriptOf(SNIPPET);

		expect({
			hasHandler: /function handleDownloadUrlGenerated\(event\)\s*\{\s*downloadUrl = event\.detail\.url;?\s*\}/.test(
				SCRIPT,
			),
			hasRune: SCRIPT.includes("$state"),
			hasState: SCRIPT.includes('let downloadUrl = "";'),
		}).toEqual({ hasHandler: true, hasRune: false, hasState: true });
	});

	it("should listen to downloadUrlGenerated with the named handler as the last attribute", () => {
		const HANDLER = (findQrCode(SNIPPET).attributes ?? []).find(
			(attribute) => attribute.type === "EventHandler" && attribute.name === "downloadUrlGenerated",
		);

		expect([
			HANDLER?.expression ? SNIPPET.slice(HANDLER.expression.start, HANDLER.expression.end) : undefined,
			attributeSources(SNIPPET).at(-1),
		]).toEqual(["handleDownloadUrlGenerated", "on:downloadUrlGenerated={handleDownloadUrlGenerated}"]);
	});

	it("should not bind the download URL", () => {
		expect(SNIPPET.includes("bind:")).toBe(false);
	});
});

// ─── Download URL: v4 (Svelte 5) ──────────────────────────────────────────────

describe("buildCodeExample download URL (v4)", () => {
	const SNIPPET = buildCodeExample(defaultProps({ shouldGenerateDownloadUrl: true }), "v4");

	it("should declare the download URL as $state", () => {
		expect(scriptOf(SNIPPET).includes('let downloadUrl = $state("");')).toBe(true);
	});

	it("should bind the download URL as the last <QRCode> attribute", () => {
		expect(attributeSources(SNIPPET).at(-1)).toBe("bind:downloadUrl");
	});

	it("should hold no handler function, no on: directive and no event.detail", () => {
		expect({
			hasDetail: SNIPPET.includes("event.detail"),
			hasFunction: SNIPPET.includes("function "),
			hasHandlerName: SNIPPET.includes("handleDownloadUrlGenerated"),
			hasOnDirective: SNIPPET.includes("on:"),
		}).toEqual({ hasDetail: false, hasFunction: false, hasHandlerName: false, hasOnDirective: false });
	});
});

// ─── Versions compared ────────────────────────────────────────────────────────

describe("buildCodeExample across versions", () => {
	const PROP_SETS: [string, Partial<PlaygroundQrCodeProps>][] = [
		["the defaults", {}],
		["a base64 logo", { logoInBase64: LIGHTNING_LOGO_IN_BASE64 }],
		["a special-character title and several props", { padding: 0, shape: "circle", size: 512, title: 'A "q" {t}' }],
		["a logo path and a non-default download format", { downloadUrlFileFormat: "png", logoPath: "/logo.svg" }],
	];

	it.each(PROP_SETS)("should produce identical v3 and v4 output with the download URL off: %s", (_, overrides) => {
		const PROPS = defaultProps(overrides);

		expect(buildCodeExample(PROPS, "v4")).toBe(buildCodeExample(PROPS, "v3"));
	});

	it.each(PROP_SETS)(
		"should differ from v3 only in the download URL wiring with the download URL on: %s",
		(_, overrides) => {
			const PROPS = defaultProps({ ...overrides, shouldGenerateDownloadUrl: true });
			const V3 = buildCodeExample(PROPS, "v3");
			const V4 = buildCodeExample(PROPS, "v4");

			expect({
				markup: markupOf(V4).replace("bind:downloadUrl", "on:downloadUrlGenerated={handleDownloadUrlGenerated}"),
				script: contentLines(scriptOf(V4).replace('$state("")', '""')),
			}).toEqual({ markup: markupOf(V3), script: linesWithoutHandler(scriptOf(V3)) });
		},
	);

	it("should compile the v3 download snippet in legacy mode and the v4 one in runes mode", () => {
		const PROPS = defaultProps({ shouldGenerateDownloadUrl: true });

		expect(() => {
			compileSnippet(buildCodeExample(PROPS, "v3"), "v3");
			compileSnippet(buildCodeExample(PROPS, "v4"), "v4");
		}).not.toThrow();
	});
});
