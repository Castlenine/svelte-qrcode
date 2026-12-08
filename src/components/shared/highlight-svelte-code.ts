type TokenKind = "attribute" | "comment" | "keyword" | "number" | "string" | "tag";

/**
 * One alternative per token kind, matched against already-escaped code: line comments, HTML comments, double-quoted
 * strings, Svelte blocks (`{#if`, `{:else`, `{/if`), tags (`&lt;QRCode`, `&lt;/script`), attribute names (directly
 * followed by `=`), keywords and numbers.
 */
const TOKEN_PATTERN =
	/\/\/[^\n]*|&lt;!--[\s\S]*?--&gt;|"(?:[^"\\\n]|\\.)*"|\{[#:/][a-z]+|&lt;\/?[A-Za-z][\w.-]*|\b[\w:]+(?==)|\b(?:const|else|export|false|from|function|if|import|let|return|true)\b|\b\d[\d.]*\b/g;

/**
 * Escapes the characters that would otherwise be parsed as markup.
 * @param code - Raw source code.
 * @returns The code with `&`, `<` and `>` escaped.
 */
function escapeHtml(code: string): string {
	return code.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

/**
 * Names the kind of a token matched by `TOKEN_PATTERN`.
 * @param token - Matched token, in escaped form.
 * @returns The token kind.
 */
function classifyToken(token: string): TokenKind {
	if (token.startsWith("//") || token.startsWith("&lt;!--")) return "comment";
	if (token.startsWith('"')) return "string";
	if (token.startsWith("{")) return "keyword";
	if (token.startsWith("&lt;")) return "tag";
	if (/^\d/.test(token)) return "number";
	if (/^(?:const|else|export|false|from|function|if|import|let|return|true)$/.test(token)) return "keyword";

	return "attribute";
}

/**
 * Highlights Svelte / JavaScript source as HTML: the code is escaped first, then each token is wrapped in a
 * `<span class="token-<kind>">`, so the result is safe for `{@html}`.
 * @param code - Raw source code.
 * @returns Escaped, highlighted HTML.
 */
function highlightSvelteCode(code: string): string {
	return escapeHtml(code).replace(
		TOKEN_PATTERN,
		(token) => `<span class="token-${classifyToken(token)}">${token}</span>`,
	);
}

export { highlightSvelteCode };
