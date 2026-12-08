import type { PlaygroundQrCodeProps } from "./options.js";

import { compile, parse } from "svelte/compiler";

import { describe, expect, it } from "vitest";

import { DEFAULT_QR_CODE_PROPS } from "$lib/index.js";

import { LIGHTNING_LOGO_IN_BASE64 } from "$shared/sample-values.js";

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

/** The subset of the Svelte 4 template AST these tests walk. */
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
	return collectNodes(parse(snippet).html as unknown as TemplateNode);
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

/** Compiles the snippet as a Svelte 4 component; throws on invalid syntax. */
function compileSnippet(snippet: string): void {
	compile(snippet, { generate: "dom" });
}

// ─── Structure ────────────────────────────────────────────────────────────────

describe("buildCodeExample structure", () => {
	it("should compile as a Svelte 4 component", () => {
		expect(() => compileSnippet(buildCodeExample(defaultProps()))).not.toThrow();
	});

	it("should import the component from the published package inside a script block", () => {
		const SNIPPET = buildCodeExample(defaultProps());
		const SCRIPT = SNIPPET.slice(SNIPPET.indexOf("<script"), SNIPPET.indexOf("</script>"));

		expect([SNIPPET.includes("<script"), SCRIPT.includes(PACKAGE_IMPORT)]).toEqual([true, true]);
	});

	it("should render a <QRCode> with the data", () => {
		expect(attributeValue(buildCodeExample(defaultProps()), "data")).toBe("https://example.com");
	});
});

// ─── Props ────────────────────────────────────────────────────────────────────

describe("buildCodeExample props", () => {
	it("should list no prop other than data when every prop is at its default", () => {
		expect(attributeNames(buildCodeExample(defaultProps()))).toEqual(["data"]);
	});

	it("should list exactly the props that differ from the defaults", () => {
		const SNIPPET = buildCodeExample(defaultProps({ color: "#ff0000", isResponsive: true, size: 512 }));

		expect(attributeNames(SNIPPET).sort()).toEqual(["color", "data", "isResponsive", "size"]);
	});

	it("should quote a plain string prop", () => {
		expect(attributeSource(buildCodeExample(defaultProps({ shape: "circle" })), "shape")).toBe('shape="circle"');
	});

	it("should put a number prop in braces", () => {
		expect(attributeSource(buildCodeExample(defaultProps({ size: 512 })), "size")).toBe("size={512}");
	});

	it("should put boolean props in braces, including a default-true prop switched off", () => {
		const SNIPPET = buildCodeExample(defaultProps({ isResponsive: true, shouldRemoveModulesBehindLogo: false }));

		expect([
			attributeSource(SNIPPET, "isResponsive"),
			attributeSource(SNIPPET, "shouldRemoveModulesBehindLogo"),
		]).toEqual(["isResponsive={true}", "shouldRemoveModulesBehindLogo={false}"]);
	});

	it("should emit a non-default number of zero", () => {
		const SNIPPET = buildCodeExample(defaultProps({ padding: 0 }));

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
		const SNIPPET = buildCodeExample(defaultProps({ gradient: GRADIENT }));
		// Pretty-printed: sibling keys of a nested object never share a line
		const LINES_WITH_SIBLING_KEYS = attributeSource(SNIPPET, "gradient")
			.split("\n")
			.filter((line) => ["colorStops", "rotationInDegrees", "type"].filter((key) => line.includes(key)).length > 1);

		expect([attributeValue(SNIPPET, "gradient"), LINES_WITH_SIBLING_KEYS]).toEqual([GRADIENT, []]);
		expect(() => compileSnippet(SNIPPET)).not.toThrow();
	});

	it("should emit nested per-anchor colors with the same value", () => {
		const ANCHORS_COLORS = { bottomLeft: { outer: "#00ff00" }, topLeft: { inner: "#ff0000", outer: "#0000ff" } };

		expect(attributeValue(buildCodeExample(defaultProps({ anchorsColors: ANCHORS_COLORS })), "anchorsColors")).toEqual(
			ANCHORS_COLORS,
		);
	});

	it("should leave out an undefined title", () => {
		expect(attributeNames(buildCodeExample(defaultProps({ title: undefined })))).toEqual(["data"]);
	});

	it("should leave out an empty title", () => {
		expect(attributeNames(buildCodeExample(defaultProps({ title: "" })))).toEqual(["data"]);
	});

	it("should leave out an empty string for another prop whose default is undefined", () => {
		expect(attributeNames(buildCodeExample(defaultProps({ modulesColor: "" })))).toEqual(["data"]);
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

		expect(attributeNames(buildCodeExample({ ...PROPS, data: "x" }))).toEqual(["data"]);
	});

	it("should include a non-empty title", () => {
		expect(attributeValue(buildCodeExample(defaultProps({ title: "My QR code" })), "title")).toBe("My QR code");
	});

	it("should never emit a prop whose value equals the component default", () => {
		const SNIPPET = buildCodeExample(defaultProps({ ...DEFAULT_QR_CODE_PROPS, data: "x" }));

		expect(attributeNames(SNIPPET)).toEqual(["data"]);
	});
});

// ─── Escaping ─────────────────────────────────────────────────────────────────

describe("buildCodeExample escaping", () => {
	it.each([
		["a double quote", 'He said "hi"'],
		["braces", "{x} and {#if y}"],
		["an ampersand entity", "Tom &amp; Jerry & co"],
		["a newline", "line one\nline two"],
		["a backslash and a backtick", "C:\\path `tick` ${x}"],
		["markup", "<script>alert(1)</script>"],
		["every special character at once", '"{&\n}<>\\'],
	])("should keep a data string with %s a valid attribute of the same value", (_, data) => {
		const SNIPPET = buildCodeExample(defaultProps({ data }));

		expect(() => compileSnippet(SNIPPET)).not.toThrow();
		expect(attributeValue(SNIPPET, "data")).toBe(data);
	});

	it("should keep a title with special characters a valid attribute of the same value", () => {
		const TITLE = 'A "quoted" {title} & more';
		const SNIPPET = buildCodeExample(defaultProps({ title: TITLE }));

		expect(attributeValue(SNIPPET, "title")).toBe(TITLE);
	});
});

// ─── Logo ─────────────────────────────────────────────────────────────────────

describe("buildCodeExample logo", () => {
	it("should abbreviate a long base64 logo with a comment instead of pasting it whole", () => {
		const SNIPPET = buildCodeExample(defaultProps({ logoInBase64: LIGHTNING_LOGO_IN_BASE64 }));
		const SCRIPT = SNIPPET.slice(SNIPPET.indexOf("<script"), SNIPPET.indexOf("</script>"));

		expect({
			// A comment line of its own, so a `//` inside a URL string cannot satisfy it
			hasComment: /^\s*(\/\/|\/\*)/m.test(SCRIPT),
			hasLogoProp: attributeNames(SNIPPET).includes("logoInBase64"),
			hasPrefix: SNIPPET.includes(LIGHTNING_LOGO_IN_BASE64.slice(0, 20)),
			isFullValueInlined: SNIPPET.includes(LIGHTNING_LOGO_IN_BASE64),
		}).toEqual({ hasComment: true, hasLogoProp: true, hasPrefix: true, isFullValueInlined: false });
	});

	it("should still compile with an abbreviated base64 logo", () => {
		expect(() =>
			compileSnippet(buildCodeExample(defaultProps({ logoInBase64: LIGHTNING_LOGO_IN_BASE64 }))),
		).not.toThrow();
	});

	it("should quote a logo path", () => {
		expect(attributeValue(buildCodeExample(defaultProps({ logoPath: "/logo.svg" })), "logoPath")).toBe("/logo.svg");
	});
});

// ─── Download URL ─────────────────────────────────────────────────────────────

describe("buildCodeExample download URL", () => {
	it("should add no download handling when the download URL is off", () => {
		const SNIPPET = buildCodeExample(defaultProps());

		expect([SNIPPET.includes("downloadUrl"), SNIPPET.includes("{#if")]).toEqual([false, false]);
	});

	it("should declare the download URL state and a handler reading event.detail.url", () => {
		const SNIPPET = buildCodeExample(defaultProps({ shouldGenerateDownloadUrl: true }));
		const SCRIPT = SNIPPET.slice(SNIPPET.indexOf("<script"), SNIPPET.indexOf("</script>"));

		expect({
			hasHandler: /function handleDownloadUrlGenerated\s*\(/.test(SCRIPT),
			hasState: SCRIPT.includes('let downloadUrl = "";'),
			readsDetailUrl: SCRIPT.includes("event.detail.url"),
		}).toEqual({ hasHandler: true, hasState: true, readsDetailUrl: true });
	});

	it("should enable the download URL and listen to downloadUrlGenerated with the named handler", () => {
		const SNIPPET = buildCodeExample(defaultProps({ shouldGenerateDownloadUrl: true }));
		const HANDLER = (findQrCode(SNIPPET).attributes ?? []).find(
			(attribute) => attribute.type === "EventHandler" && attribute.name === "downloadUrlGenerated",
		);

		expect([
			attributeValue(SNIPPET, "shouldGenerateDownloadUrl"),
			HANDLER?.expression ? SNIPPET.slice(HANDLER.expression.start, HANDLER.expression.end) : undefined,
		]).toEqual([true, "handleDownloadUrlGenerated"]);
	});

	it("should render a link inside an {#if downloadUrl} block", () => {
		const SNIPPET = buildCodeExample(defaultProps({ shouldGenerateDownloadUrl: true }));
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
		const SNIPPET = buildCodeExample(defaultProps({ downloadUrlFileFormat: "png", shouldGenerateDownloadUrl: true }));

		expect(() => compileSnippet(SNIPPET)).not.toThrow();
		expect(attributeValue(SNIPPET, "downloadUrlFileFormat")).toBe("png");
	});
});
