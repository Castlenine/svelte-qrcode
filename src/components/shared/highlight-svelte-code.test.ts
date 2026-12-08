import { describe, expect, it } from "vitest";

import { highlightSvelteCode } from "./highlight-svelte-code.js";

// ─── Helpers ──────────────────────────────────────────────────────────────────

const TOKEN_SPAN = /<span class="token-[a-z]+">|<\/span>/g;

/** Removes the token spans and decodes the three escaped characters, recovering the source text. */
function toPlainText(html: string): string {
	return html.replaceAll(TOKEN_SPAN, "").replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&amp;", "&");
}

/** The output with the token spans removed, still escaped. */
function withoutSpans(html: string): string {
	return html.replaceAll(TOKEN_SPAN, "");
}

/** Wraps `text` the way a token of `kind` is expected to appear. */
function token(kind: string, text: string): string {
	return `<span class="token-${kind}">${text}</span>`;
}

const SAMPLE_SNIPPET = [
	"<script>",
	'\timport QRCode from "@castlenine/svelte-qrcode";',
	"",
	'\tlet downloadUrl = "";',
	"",
	"\tfunction handleDownloadUrlGenerated(event) {",
	"\t\tdownloadUrl = event.detail.url;",
	"\t}",
	"</script>",
	"",
	"<!-- Rendered QR code -->",
	'<QRCode data="https://castlenine.io" size={512} on:downloadUrlGenerated={handleDownloadUrlGenerated} />',
	"",
	"{#if downloadUrl}",
	'\t<a href={downloadUrl} download="qrcode.svg">Download</a>',
	"{:else}",
	"\t<p>Generating…</p>",
	"{/if}",
].join("\n");

// ─── Escaping ─────────────────────────────────────────────────────────────────

describe("highlightSvelteCode escaping", () => {
	it("should never let raw markup from the input through", () => {
		const HTML = highlightSvelteCode("<script>alert(1)</script><img src=x onerror=alert(1)>");

		expect([HTML.includes("<script"), HTML.includes("</script"), HTML.includes("<img")]).toEqual([false, false, false]);
	});

	it("should escape <, > and & in plain text", () => {
		expect(withoutSpans(highlightSvelteCode("a < b && c > d"))).toBe("a &lt; b &amp;&amp; c &gt; d");
	});

	it("should escape & before the other characters so an existing entity stays literal", () => {
		expect(withoutSpans(highlightSvelteCode("&lt;"))).toBe("&amp;lt;");
	});

	it("should emit no tag other than token spans", () => {
		const TAGS = highlightSvelteCode(SAMPLE_SNIPPET).match(/<\/?[a-zA-Z][^>]*>/g) ?? [];

		expect(TAGS.filter((tag) => !/^<span class="token-[a-z]+">$|^<\/span>$/.test(tag))).toEqual([]);
	});

	it("should return an empty string for empty input", () => {
		expect(highlightSvelteCode("")).toBe("");
	});
});

// ─── Text preservation ────────────────────────────────────────────────────────

describe("highlightSvelteCode text preservation", () => {
	it.each([
		["a full Svelte snippet", SAMPLE_SNIPPET],
		["markup injection", "<script>alert(1)</script>"],
		["plain prose", "Hello, world. No tokens here!"],
		["entities and symbols", "&amp; &lt; < > & ; # { } \\ `"],
		["unicode", "Été ✓ 😀 — “quotes”"],
		["an unterminated string", '"never closed'],
	])("should preserve the text of %s after unescaping", (_, code) => {
		expect(toPlainText(highlightSvelteCode(code))).toBe(code);
	});

	it("should leave text with no token unwrapped", () => {
		expect(highlightSvelteCode("hello world")).toBe("hello world");
	});
});

// ─── Tokens ───────────────────────────────────────────────────────────────────

describe("highlightSvelteCode tokens", () => {
	it("should wrap a line comment", () => {
		expect(highlightSvelteCode("x // note")).toContain(token("comment", "// note"));
	});

	it("should wrap an HTML comment in escaped form", () => {
		expect(highlightSvelteCode("<!-- note -->")).toContain(token("comment", "&lt;!-- note --&gt;"));
	});

	it("should wrap a double-quoted string", () => {
		expect(highlightSvelteCode('x = "hello"')).toContain(token("string", '"hello"'));
	});

	it("should keep a URL inside a string as one string token, not a comment", () => {
		const HTML = highlightSvelteCode('"https://castlenine.io"');

		expect([HTML, HTML.includes("token-comment")]).toEqual([token("string", '"https://castlenine.io"'), false]);
	});

	it.each(["import", "from", "let", "function"])("should wrap the keyword %s", (keyword) => {
		expect(highlightSvelteCode(`${keyword} `)).toContain(token("keyword", keyword));
	});

	it("should not wrap a keyword that is only part of an identifier", () => {
		expect(highlightSvelteCode("letter imported")).toBe("letter imported");
	});

	it("should wrap a number", () => {
		expect(highlightSvelteCode("size = 512")).toContain(token("number", "512"));
	});

	it("should not wrap digits inside an identifier", () => {
		expect(highlightSvelteCode("value2")).toBe("value2");
	});

	it("should wrap a capitalized component tag in escaped form", () => {
		expect(highlightSvelteCode("<QRCode />")).toContain(token("tag", "&lt;QRCode"));
	});

	it("should wrap a closing script tag in escaped form", () => {
		expect(highlightSvelteCode("</script>")).toContain(token("tag", "&lt;/script"));
	});

	it.each(["{#if", "{:else", "{/if"])("should wrap the Svelte block %s in a token span", (block) => {
		const TOKEN_TEXTS = [
			...highlightSvelteCode(`${block} x}`).matchAll(/<span class="token-[a-z]+">([^<]*)<\/span>/g),
		].map((match) => match[1]);

		expect(TOKEN_TEXTS).toContain(block);
	});

	it("should wrap an attribute name directly followed by =", () => {
		expect(highlightSvelteCode("<QRCode size={512} />")).toContain(token("attribute", "size"));
	});

	it("should highlight every token family in a full snippet", () => {
		const KINDS = new Set(
			[...highlightSvelteCode(SAMPLE_SNIPPET).matchAll(/<span class="token-([a-z]+)">/g)].map((match) => match[1]),
		);

		expect([...KINDS].sort()).toEqual(["attribute", "comment", "keyword", "number", "string", "tag"]);
	});
});
