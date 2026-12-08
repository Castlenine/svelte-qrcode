import { assertInvariant } from "#lib/qrcode/invariant.js";

const XML_ENTITIES: Readonly<Record<string, string>> = {
	'"': "&quot;",
	"&": "&amp;",
	"'": "&#39;",
	"<": "&lt;",
	">": "&gt;",
};

const XML_SPECIAL_CHARACTERS = /["&'<>]/g;

/**
 * Escapes a string for use inside an XML attribute value or text node, so consumer-supplied values (colors,
 * ids, logo URLs) cannot break out of the markup the SVG is rendered with.
 * @param value - Raw string.
 * @returns `value` with `&`, `<`, `>`, `"` and `'` replaced by entities.
 * @throws {Error} When `value` is not a string.
 */
function escapeXml(value: string): string {
	assertInvariant(typeof value === "string", `escapeXml expects a string, received ${typeof value}`);

	return value.replace(XML_SPECIAL_CHARACTERS, (character) => XML_ENTITIES[character] ?? character);
}

export { escapeXml };
