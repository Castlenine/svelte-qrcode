import { describe, expect, it } from "vitest";

import { escapeXml } from "./escape.js";

// ─── Tests ────────────────────────────────────────────────────────────────────

describe("escapeXml", () => {
	it.each([
		["&", "&amp;"],
		["<", "&lt;"],
		[">", "&gt;"],
		['"', "&quot;"],
		["'", "&#39;"],
	] as const)("replaces %j with its entity", (character, expectedEntity) => {
		// Both the named and the numeric form of the apostrophe are valid XML; accept either
		const ACCEPTED = character === "'" ? ["&#39;", "&apos;", "&#x27;"] : [expectedEntity];

		expect(ACCEPTED).toContain(escapeXml(character));
	});

	it("escapes every special character in a mixed string and keeps the rest in place", () => {
		const ESCAPED = escapeXml(`a&b<c>d"e'f`).replace(/&(?:apos|#x27);/g, "&#39;");

		expect(ESCAPED).toBe("a&amp;b&lt;c&gt;d&quot;e&#39;f");
	});

	it("escapes an ampersand that already starts an entity (no double-escape shortcut)", () => {
		expect(escapeXml("&amp;")).toBe("&amp;amp;");
	});

	it.each([
		["plain ASCII", "rgb(10, 20, 30) #ff00ff"],
		["data URL characters", "data:image/png;base64,iVBORw0KGgo+/=="],
		["multi-byte UTF-8 and emoji", "héllo 世界 😀"],
		["whitespace and control-free punctuation", " \t\n!#$%()*+,-./:;=?@[\\]^_`{|}~"],
		["empty string", ""],
	])("leaves %s unchanged", (_, value) => {
		expect(escapeXml(value)).toBe(value);
	});

	it("produces text a parser decodes back to the original string", () => {
		const ORIGINAL = `red"/><script>alert('x')</script>&`;
		const DECODED = escapeXml(ORIGINAL)
			.replace(/&lt;/g, "<")
			.replace(/&gt;/g, ">")
			.replace(/&quot;/g, '"')
			.replace(/&(?:#39|apos|#x27);/g, "'")
			.replace(/&amp;/g, "&");

		expect(DECODED).toBe(ORIGINAL);
	});
});
