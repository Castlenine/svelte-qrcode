import type { AST } from "svelte-eslint-parser";
import type { CompileOptions } from "svelte/compiler";
import type { Rule } from "eslint";

import { loadConfig } from "@sveltejs/load-config";

import { defineConfig } from "eslint/config";
import globals from "globals";
import js from "@eslint/js";
import perfectionist from "eslint-plugin-perfectionist";
import prettier from "eslint-config-prettier/flat";
import security from "eslint-plugin-security";
import sonarjs from "eslint-plugin-sonarjs";
import svelte from "eslint-plugin-svelte";
import tseslint from "typescript-eslint";

const SVELTE_CONFIG_RESULT = await loadConfig(import.meta.dirname, { traverse: false });

// SvelteKit 3 keeps the Svelte config inside `sveltekit({...})` in vite.config.ts; without it the Svelte
// parser silently loses the project's compiler options, so a missing or broken config must fail the lint
if (SVELTE_CONFIG_RESULT == null || "error" in SVELTE_CONFIG_RESULT) {
	throw new Error("eslint.config.ts: could not load the Svelte config from vite.config.ts", {
		cause: SVELTE_CONFIG_RESULT?.error,
	});
}

// `compilerOptions.runes` is a function (runes forced outside `node_modules`), and `eslint --cache` / `--concurrency`
// reject function values in `languageOptions`. ESLint never lints `node_modules`, so the function is resolved once,
// for a project file
const { runes, ...otherCompilerOptions }: CompileOptions = SVELTE_CONFIG_RESULT.config.compilerOptions ?? {};
const SVELTE_COMPILER_OPTIONS = {
	...otherCompilerOptions,
	runes: typeof runes === "function" ? runes({ filename: "src/lib/index.ts" }) : runes,
};

// ─── Local Rules ──────────────────────────────────────────────────────────────

const NO_SINGLE_QUOTED_DOUBLE_QUOTE_META: Rule.RuleMetaData = {
	type: "problem",
	fixable: "code",
	schema: [],
	messages: {
		singleQuotedDoubleQuote:
			"Single-quoted attribute value holds a double quote, which Prettier breaks; use double quotes with &quot;.",
	},
};

/**
 * prettier-plugin-svelte reprints every quoted attribute value inside double quotes without escaping its content, so
 * `caption='a="b"'` turns into the unparsable `caption="a="b""`. This rule runs before Prettier in every fix pipeline
 * and rewrites such a value to `caption="a=&quot;b&quot;"` — the form `svelte/no-useless-mustaches` also produces
 * from `caption={'a="b"'}`. Only the literal parts are escaped; `{…}` expressions in the value stay untouched.
 */
const NO_SINGLE_QUOTED_DOUBLE_QUOTE = {
	meta: NO_SINGLE_QUOTED_DOUBLE_QUOTE_META,
	create(context: Rule.RuleContext) {
		const SOURCE_TEXT = context.sourceCode.text;

		return {
			SvelteAttribute(node: AST.SvelteAttribute) {
				const FIRST_VALUE = node.value.at(0);
				const LAST_VALUE = node.value.at(-1);

				if (FIRST_VALUE == null || LAST_VALUE == null) return;

				const OPENING_QUOTE_INDEX = FIRST_VALUE.range[0] - 1;

				if (SOURCE_TEXT[OPENING_QUOTE_INDEX] !== "'") return;

				const LITERALS = node.value.filter((value): value is AST.SvelteLiteral => value.type === "SvelteLiteral");
				const HAS_DOUBLE_QUOTE = LITERALS.some((literal) => SOURCE_TEXT.slice(...literal.range).includes('"'));

				if (!HAS_DOUBLE_QUOTE) return;

				const CLOSING_QUOTE_INDEX = LAST_VALUE.range[1];
				context.report({
					loc: node.loc,
					messageId: "singleQuotedDoubleQuote",
					fix(fixer) {
						return [
							fixer.replaceTextRange([OPENING_QUOTE_INDEX, OPENING_QUOTE_INDEX + 1], '"'),
							...LITERALS.map((literal) =>
								fixer.replaceTextRange(literal.range, SOURCE_TEXT.slice(...literal.range).replaceAll('"', "&quot;")),
							),
							fixer.replaceTextRange([CLOSING_QUOTE_INDEX, CLOSING_QUOTE_INDEX + 1], '"'),
						];
					},
				});
			},
		};
	},
};

// ─── Fully Specified Imports ──────────────────────────────────────────────────

// The string literal holding a module specifier: static and dynamic imports, re-exports, `import x = require()`,
// `typeof import()` type queries, and the module path given to Vitest's `vi.mock` family
const MODULE_SPECIFIER_SELECTOR =
	":matches(ImportDeclaration, ExportNamedDeclaration, ExportAllDeclaration, ImportExpression, TSExternalModuleReference, TSImportType, CallExpression[callee.object.name='vi'][callee.property.name=/^(?:mock|doMock|unmock|doUnmock|importActual|importMock)$/]) > Literal";

// esquery regex literals end at the first `/`, so the slash is written as `\x2F`. Bare `.` and `..` count too
const RELATIVE_OR_SUBPATH_SPECIFIER = String.raw`^(?:\.\.?(?:\x2F|$)|#)`;
const TYPESCRIPT_EXTENSION = String.raw`\.[cm]?tsx?`;
// Any file extension (`.js`, `.svelte`, `.png`, …); a `.ts` ending is reported by the second restriction instead
const FULLY_SPECIFIED_EXTENSION = String.raw`\.[A-Za-z0-9]+`;
const QUERY_SUFFIX = String.raw`(?:\?[^?]*)?$`;

const FULLY_SPECIFIED_IMPORT_RESTRICTIONS = [
	{
		selector: `${MODULE_SPECIFIER_SELECTOR}[value=/${RELATIVE_OR_SUBPATH_SPECIFIER}(?!.*(?:${TYPESCRIPT_EXTENSION}|${FULLY_SPECIFIED_EXTENSION})${QUERY_SUFFIX})/]`,
		message:
			"Fully specify relative and `#` imports: `.js` for TypeScript modules, `.svelte` for components (never `.ts`).",
	},
	{
		selector: `${MODULE_SPECIFIER_SELECTOR}[value=/${RELATIVE_OR_SUBPATH_SPECIFIER}.*${TYPESCRIPT_EXTENSION}${QUERY_SUFFIX}/]`,
		message:
			"Import TypeScript modules through their `.js` ending, never `.ts`: the `.ts` source is resolved from the `.js` specifier.",
	},
] as const;

const CONFIGURATION = defineConfig(
	// ─── Global Ignores ───────────────────────────────────────────────────────────
	{
		ignores: [
			// Node modules
			"node_modules/",
			// Output
			".svelte-kit/",
			// Build output (`build/` from `vite build`, `dist/` from `svelte-package`)
			"build/",
			"dist/",
			// Static assets
			"static/",
			// Vite
			"vite.config.js.timestamp-*",
			"vite.config.ts.timestamp-*",
			// Test results & coverage
			"coverage/",
			"test-results/",
			"test-results-vitest/",
			".vitest-attachments/",
			".vitest/",
			"__screenshots__/",
			// Logs
			"*-debug.log",
			"*.log",
			"*.log-*",
			"*.log.*",
			"*.logs",
			"logs/",
			// Backup & local files
			"*.backup",
			"*.backup.*",
			"*.bak",
			"*.bak.*",
			"*.local",
			"*.local.*",
			"*.local-backup",
			"*.local-backup.*",
			"local-files/",
			// OS generated files
			".DS_Store",
			"Thumbs.db",
			// PNPM store
			".pnpm-store/",
			// ggshield cache
			".cache_ggshield",
		],
	},

	// ─── Base: ESLint Recommended ─────────────────────────────────────────────────
	js.configs.recommended,

	// ─── TypeScript: Recommended Type-Checked ─────────────────────────────────────
	tseslint.configs.recommendedTypeChecked,

	// ─── Global Language Options ──────────────────────────────────────────────────
	{
		languageOptions: {
			// Root configs and scripts run in Node
			globals: {
				...globals.node,
			},
			parserOptions: {
				projectService: true,
			},
		},
	},
	{
		// The component and the demo routes run in the browser (and in Node during SSR)
		files: ["src/**"],
		languageOptions: {
			globals: {
				...globals.browser,
				...globals.node,
			},
		},
	},

	// ─── Svelte ───────────────────────────────────────────────────────────────────
	svelte.configs.recommended,
	{
		files: ["**/*.svelte", "**/*.svelte.ts", "**/*.svelte.js"],
		languageOptions: {
			parserOptions: {
				projectService: true,
				extraFileExtensions: [".svelte"],
				parser: tseslint.parser,
				// Only the keys svelte-eslint-parser reads: the full resolved SvelteKit 3 config carries functions
				// (the adapter, the preprocessor) that `eslint --concurrency` cannot serialize
				svelteConfig: { compilerOptions: SVELTE_COMPILER_OPTIONS },
			},
		},
		rules: {
			"svelte/no-dom-manipulating": "warn",
			"svelte/prefer-class-directive": "warn",
			"svelte/prefer-style-directive": "warn",
		},
	},
	{
		files: ["**/*.svelte"],
		plugins: { project: { rules: { "no-single-quoted-double-quote": NO_SINGLE_QUOTED_DOUBLE_QUOTE } } },
		rules: {
			"project/no-single-quoted-double-quote": "error",
		},
	},

	// ─── Import & Export Ordering ────────────────────────────────────────────────
	// Import declaration ordering is not linted: no ESLint plugin auto-fixes declaration order by variable name (all
	// sort by module path). Member and export sorting: perfectionist with types-first grouping
	{
		plugins: { perfectionist },
		rules: {
			"perfectionist/sort-named-imports": [
				"warn",
				{
					type: "natural",
					groups: ["type", "value"],
					customGroups: [
						{ groupName: "type", modifiers: ["type"], selector: "import" },
						{ groupName: "value", modifiers: ["value"], selector: "import" },
					],
				},
			],
			"perfectionist/sort-named-exports": [
				"warn",
				{
					type: "natural",
					groups: ["type", "value"],
					customGroups: [
						{ groupName: "type", modifiers: ["type"], selector: "export" },
						{ groupName: "value", modifiers: ["value"], selector: "export" },
					],
				},
			],
			"perfectionist/sort-exports": [
				"warn",
				{
					type: "natural",
					groups: ["type", "value"],
					customGroups: [
						{ groupName: "type", modifiers: ["type"], selector: "export" },
						{ groupName: "value", modifiers: ["value"], selector: "export" },
					],
				},
			],
		},
	},

	// ─── SonarJS: Code Quality ───────────────────────────────────────────────────
	{
		plugins: { sonarjs },
		rules: {
			"sonarjs/cognitive-complexity": ["warn", 20],
			"sonarjs/no-identical-functions": "warn",
			"sonarjs/no-all-duplicated-branches": "warn",
			"sonarjs/no-collapsible-if": "warn",
			"sonarjs/no-duplicated-branches": "warn",
		},
	},

	// ─── Security ─────────────────────────────────────────────────────────────────
	{
		plugins: { security },
		rules: {
			"security/detect-object-injection": "off", // Flags all bracket notation (obj[key]) — excessive false positives in TypeScript where bracket access is type-safe
			"security/detect-non-literal-regexp": "warn",
			"security/detect-non-literal-fs-filename": "warn",
			"security/detect-eval-with-expression": "error",
			"security/detect-no-csrf-before-method-override": "warn",
			"security/detect-possible-timing-attacks": "warn",
			"security/detect-unsafe-regex": "warn",
		},
	},

	// ─── Custom Rules ─────────────────────────────────────────────────────────────
	{
		rules: {
			// ── Complexity ──
			"max-lines-per-function": ["warn", { max: 120, skipBlankLines: true, skipComments: true }],
			"max-params": ["warn", { max: 5 }],

			// ── Type-Checked Overrides ──
			"@typescript-eslint/no-unsafe-return": "warn",
			"@typescript-eslint/no-unsafe-call": "warn",
			"@typescript-eslint/no-unsafe-member-access": "warn",
			"@typescript-eslint/no-unsafe-assignment": "warn",
			"@typescript-eslint/no-unsafe-argument": "warn",
			"@typescript-eslint/unbound-method": "off", // Svelte passes methods as references (onclick={handler}); this rule false-positives because Svelte handles binding internally
			"@typescript-eslint/await-thenable": "warn",
			"@typescript-eslint/no-unnecessary-type-assertion": "warn",
			"@typescript-eslint/no-misused-promises": "warn",
			"@typescript-eslint/no-floating-promises": "warn",

			// ── Correctness (override recommended levels) ──
			"no-undef": "off", // TypeScript compiler catches undefined variables; this rule false-positives on global types, ambient declarations, and Svelte runes
			"no-useless-assignment": "error", // May false-positive on Svelte $bindable() — value is read by parent via bind: directive (https://github.com/sveltejs/eslint-plugin-svelte/issues/1478).
			// If you encounter a false positive for `no-useless-assignment` due to Svelte's $bindable() usage, add: `// eslint-disable-next-line no-useless-assignment -- $bindable() values are accessed by parents via Svelte's bind: directive (see eslint-plugin-svelte#1478)`
			"no-loss-of-precision": "error",
			"no-nonoctal-decimal-escape": "error",

			// ── Style ──
			"@typescript-eslint/naming-convention": [
				"warn",
				{ selector: "default", format: ["camelCase"] },
				{ selector: "variable", format: ["camelCase", "PascalCase", "UPPER_CASE"] },
				{ selector: "parameter", format: ["camelCase"], leadingUnderscore: "allow" },
				{ selector: "function", format: ["camelCase"] },
				{ selector: "typeLike", format: ["PascalCase"] },
				{ selector: "enumMember", format: ["UPPER_CASE"] },
				{ selector: "objectLiteralProperty", format: null },
				{ selector: "typeProperty", modifiers: ["requiresQuotes"], format: null },
				{ selector: "objectLiteralMethod", format: ["camelCase"] },
				{ selector: "classProperty", format: ["camelCase"] },
				{ selector: "classProperty", modifiers: ["static"], format: ["camelCase", "UPPER_CASE"] },
				{ selector: "classProperty", modifiers: ["private"], format: ["camelCase"] },
				{ selector: "classMethod", format: ["camelCase"] },
				{ selector: "import", format: null },
			],
			"@typescript-eslint/no-inferrable-types": "error",
			"@typescript-eslint/no-namespace": "error",
			"@typescript-eslint/consistent-type-imports": ["error", { prefer: "type-imports" }],
			"@typescript-eslint/no-unused-vars": [
				"warn",
				{
					args: "all",
					argsIgnorePattern: "^_",
					caughtErrors: "all",
					caughtErrorsIgnorePattern: "^_",
					destructuredArrayIgnorePattern: "^_",
					varsIgnorePattern: "^_",
					ignoreRestSiblings: true,
				},
			],
			"@typescript-eslint/no-non-null-assertion": "warn",
			"@typescript-eslint/no-dynamic-delete": "warn",
			"@typescript-eslint/default-param-last": "warn",
			"@typescript-eslint/no-unnecessary-type-constraint": "error",
			"@typescript-eslint/no-useless-constructor": "error",
			"@typescript-eslint/no-useless-empty-export": "error",
			"@typescript-eslint/require-await": "warn",
			"@typescript-eslint/no-misused-new": "error",
			"@typescript-eslint/no-unsafe-declaration-merging": "error",
			"@typescript-eslint/no-redeclare": "error",
			"@typescript-eslint/no-dupe-class-members": "error",
			"@typescript-eslint/prefer-optional-chain": "warn",
			"@typescript-eslint/prefer-nullish-coalescing": "warn",
			"@typescript-eslint/prefer-readonly": "warn",
			"@typescript-eslint/consistent-type-definitions": ["warn", "interface"],
			"@typescript-eslint/switch-exhaustiveness-check": "warn",
			"@typescript-eslint/no-unnecessary-condition": "warn",
			"@typescript-eslint/no-unnecessary-template-expression": "warn",
			"@typescript-eslint/ban-ts-comment": [
				"warn",
				{
					"ts-expect-error": "allow-with-description",
					"ts-ignore": "allow-with-description",
					"ts-nocheck": "allow-with-description",
					minimumDescriptionLength: 10,
				},
			],

			// ── Core Style ──
			"prefer-const": ["error", { destructuring: "all" }],
			"no-var": "error",
			"no-param-reassign": "error",
			"prefer-template": "warn",
			"no-lonely-if": "warn",
			"one-var": ["error", "never"],
			"no-unneeded-ternary": "error",
			"no-useless-rename": "error",
			"no-useless-catch": "error",
			"no-lone-blocks": "error",
			"no-eval": "error",
			"no-negated-condition": "warn",
			"default-case-last": "warn",
			"prefer-exponentiation-operator": "warn",
			"operator-assignment": "warn",
			"logical-assignment-operators": "warn",
			"no-extra-boolean-cast": "error",
			"no-unused-private-class-members": "warn",
			"no-label-var": "error",
			// Carried over from the former .eslintrc.cjs (no upstream equivalent)
			"object-shorthand": ["warn", "always"],
			"prefer-arrow-callback": "error",
			"no-inner-declarations": ["error", "functions"],
			"no-object-constructor": "error",

			// ── Suspicious ──
			eqeqeq: ["warn", "smart"],
			"@typescript-eslint/no-explicit-any": "warn",
			"no-debugger": "warn",
			// A published component must not log; it has no console stripper, so only failures reported to the
			// consumer (`console.error` / `console.warn`) are allowed
			"no-console": ["warn", { allow: ["error", "warn"] }],
			"no-empty": ["warn", { allowEmptyCatch: false }],
			"no-return-assign": "warn",
		},
	},

	// ─── Fully Specified Imports ──────────────────────────────────────────────────
	// The `src/lib/` blocks below replace this `no-restricted-syntax` array, so they repeat these restrictions
	{
		files: ["src/**", "*.ts", "*.js", ".commitlintrc.ts", ".ncurc.js"],
		rules: {
			"no-restricted-syntax": ["error", ...FULLY_SPECIFIED_IMPORT_RESTRICTIONS],
		},
	},

	// ─── Override: Test Files ─────────────────────────────────────────────────────
	{
		files: ["**/*.test.ts", "**/*.spec.ts"],
		rules: {
			"sonarjs/cognitive-complexity": "off", // Test suites have deeply nested describe/it blocks and complex setup
			"max-lines-per-function": "off", // Test functions are naturally long with multiple assertions and scenarios
			"max-params": "off", // Parameterized tests and test utilities often require many parameters
			"@typescript-eslint/no-explicit-any": "off", // Tests frequently mock and stub with dynamic types
			"@typescript-eslint/no-unsafe-assignment": "off", // Test fixtures and mock data are often untyped
			"@typescript-eslint/no-unsafe-member-access": "off", // Accessing mock/stub properties requires untyped access
			"@typescript-eslint/no-unsafe-call": "off", // Calling mocked functions triggers unsafe-call false positives
		},
	},

	// ─── Override: Test Helpers ───────────────────────────────────────────────────
	{
		files: ["src/test-helpers/**/*.ts"],
		rules: {
			"security/detect-non-literal-fs-filename": "off", // Test-only helpers read WebAssembly binaries whose paths `require.resolve` finds in `node_modules` at runtime; no path comes from user input
		},
	},

	// ─── Override: Published Library ──────────────────────────────────────────────
	// Peer floor svelte ^5.25.6: server-rendering a consumer's prop binding crashes before 5.25.6
	{
		files: ["src/lib/**"],
		ignores: ["src/lib/**/*.test.ts"],
		rules: {
			"no-restricted-imports": [
				"error",
				{
					patterns: [
						{
							regex: "^#(?:components|playground|routes|shared|test-helpers)(?![\\w-])",
							message:
								"Published `src/lib/` code must not import the demo components, the demo routes, or the test helpers.",
						},
						{
							regex:
								"^svelte/(?!(?:action|animate|easing|elements|events|legacy|motion|reactivity|reactivity/window|store|transition)$)",
							message:
								"src/lib must stay compatible with the svelte ^5.25.6 peer floor: import only the public `svelte/*` subpaths that 5.25.6 ships",
						},
					],
					paths: [
						{
							name: "svelte",
							allowImportNames: [
								"Component",
								"ComponentProps",
								"Snippet",
								"createRawSnippet",
								"flushSync",
								"getAllContexts",
								"getContext",
								"hasContext",
								"hydrate",
								"mount",
								"onDestroy",
								"onMount",
								"setContext",
								"tick",
								"unmount",
								"untrack",
							],
							message:
								"src/lib must stay compatible with the svelte ^5.25.6 peer floor: import only the non-legacy `svelte` exports that 5.25.6 ships (no `afterUpdate`, `beforeUpdate` or `createEventDispatcher`)",
						},
					],
				},
			],
			"no-restricted-syntax": [
				"error",
				...FULLY_SPECIFIED_IMPORT_RESTRICTIONS,
				{
					selector: "ImportExpression[source.value=/^#(?:components|playground|routes|shared|test-helpers)(?![\\w-])/]",
					message:
						"Published `src/lib/` code must not import the demo components, the demo routes, or the test helpers.",
				},
				// Runes and template syntax added after Svelte 5.25.6
				{
					selector: "MemberExpression[object.name='$state'][property.name='eager']",
					message: "src/lib must stay compatible with the svelte ^5.25.6 peer floor: `$state.eager` needs 5.41",
				},
				{
					selector: "MemberExpression[object.name='$effect'][property.name='pending']",
					message: "src/lib must stay compatible with the svelte ^5.25.6 peer floor: `$effect.pending` needs 5.36",
				},
				{
					selector: "SvelteAttachTag",
					message: "src/lib must stay compatible with the svelte ^5.25.6 peer floor: `{@attach}` needs 5.29",
				},
				{
					selector:
						":matches(SvelteScriptElement, SvelteMustacheTag, SvelteIfBlock, SvelteEachBlock, SvelteKeyBlock, SvelteDirective, SvelteSpreadAttribute, SvelteRenderTag, SvelteHTMLTag, SvelteConstTag) AwaitExpression:not(:function AwaitExpression)",
					message:
						"src/lib must stay compatible with the svelte ^5.25.6 peer floor: top-level, `$derived`, and template `await` need 5.36",
				},
				{
					selector: "SvelteDeclarationTag",
					message:
						"`{const}`/`{let}` declaration tags need Svelte 5.56 — src/lib must stay compatible with the svelte ^5.25.6 peer floor; use `{@const}` or a script-level `$derived`",
				},
			],
		},
	},
	{
		files: ["src/lib/**/*.test.ts"],
		rules: {
			"no-restricted-imports": [
				"error",
				{
					patterns: [
						{
							regex: "^#(?:components|playground|routes|shared)(?![\\w-])",
							message: "`src/lib/` tests must not import the demo components or routes.",
						},
					],
				},
			],
			"no-restricted-syntax": [
				"error",
				...FULLY_SPECIFIED_IMPORT_RESTRICTIONS,
				{
					selector: "ImportExpression[source.value=/^#(?:components|playground|routes|shared)(?![\\w-])/]",
					message: "`src/lib/` tests must not import the demo components or routes.",
				},
				{
					selector:
						"CallExpression[callee.object.name='vi'][callee.property.name=/^(?:mock|doMock|unmock|doUnmock|importActual|importMock)$/][arguments.0.value=/^#(?:components|playground|routes|shared)(?![\\w-])/]",
					message: "`src/lib/` tests must not mock or load the demo components or routes.",
				},
			],
		},
	},

	// ─── Override: Config Files ───────────────────────────────────────────────────
	{
		files: ["*.config.ts", "*.config.js", ".commitlintrc.ts", ".ncurc.js"],
		rules: {
			"@typescript-eslint/naming-convention": "off", // Config files must match external tool schemas (Vite, ESLint, commitlint) which use their own naming
		},
	},

	// ─── Override: Vite Config ────────────────────────────────────────────────────
	{
		files: ["vite.config.ts"],
		rules: {
			"max-lines-per-function": "off", // Vite config is naturally long with multiple plugins and options
		},
	},

	// ─── Override: Root Scripts ────────────────────────────────────────────────────
	{
		files: ["*.ts"],
		rules: {
			"no-console": "off", // Root-level CLI scripts report through stdout/stderr; only the published `src/lib/` must stay silent
		},
	},

	// ─── Prettier (MUST be last — disables conflicting formatting rules) ──────────
	prettier,
);

export default CONFIGURATION;
