import type { UserConfig } from "@commitlint/types";

const CONFIGURATION = {
	extends: ["@commitlint/config-conventional"],
	// A local `parserOpts` object REPLACES the conventional-commits preset's parser options rather than
	// extending them, so every option the preset supplies (conventional-changelog-conventionalcommits
	// `createParserOpts`) is restated here — dropping `breakingHeaderPattern` or `noteKeywords` would
	// silently stop `feat!:` headers and `BREAKING CHANGE:` footers from producing a breaking note.
	// Both header patterns deliberately differ from the preset's `^(\w*)(?:\((.*)\))?!?: (.*)$` (10.4.1)
	// in three captures:
	// - type `[\w-]+` instead of `\w*` — `\w*` can never match the hyphenated types declared in the enum
	//   below (`BREAKING-CHANGE`, `cherry-pick`); they fail with misleading `type-empty` errors;
	// - scope `[^)]*` instead of `.*` — a scope cannot contain nested parentheses;
	// - subject `.+` instead of `.*` — the subject must be non-empty.
	parserPreset: {
		parserOpts: {
			// eslint-disable-next-line security/detect-unsafe-regex
			headerPattern: /^([\w-]+)(?:\(([^)]*)\))?!?: (.+)$/,
			// eslint-disable-next-line security/detect-unsafe-regex
			breakingHeaderPattern: /^([\w-]+)(?:\(([^)]*)\))?!: (.+)$/,
			headerCorrespondence: ["type", "scope", "subject"],
			noteKeywords: ["BREAKING CHANGE", "BREAKING-CHANGE"],
			issuePrefixes: ["#"],
			revertPattern: /^(?:Revert|revert:)\s"?([\s\S]+?)"?\s*This reverts commit (\w*)\./i,
			revertCorrespondence: ["header", "hash"],
		},
	},
	rules: {
		"header-trim": [2, "always"],
		"header-max-length": [2, "always", 160],
		"body-leading-blank": [2, "always"],
		"body-max-line-length": [2, "always", 1000],
		"footer-leading-blank": [2, "always"],
		"footer-max-line-length": [2, "always", 160],
		"scope-case": [1, "always", "lower-case"],
		// Disabled: a mid-sentence acronym (URL, API, SSR, CSP) satisfies none of commitlint's
		// allowed cases, so every technically accurate subject in this stack would warn.
		// `subject-empty`, `subject-full-stop` and `header-max-length` still guard the subject.
		"subject-case": [0],
		"subject-empty": [2, "never"],
		"subject-full-stop": [2, "never", "."],
		// `upper-case` is allowed solely for the `BREAKING-CHANGE` type; the type-enum below still
		// restricts which types are legal, so this loosens nothing else.
		"type-case": [2, "always", ["lower-case", "upper-case"]],
		"type-empty": [2, "never"],
		"type-enum": [
			2,
			"always",
			[
				// A commit whose sole content is the backward-incompatible break; otherwise use `<type>!:` with a `BREAKING CHANGE:` footer.
				"BREAKING-CHANGE",
				// Build pipeline and produced artifact: Vite/SvelteKit build config, svelte-package output, publint, build scripts.
				"build",
				// Hand-authored cherry-pick commit whose original message is not reused.
				"cherry-pick",
				// Residual maintenance fitting no other type — never deps, config, or build.
				"chore",
				// Continuous integration and deployment configuration, workflow scripts, automation.
				"ci",
				// Non-documentation inline comments (explanations, section banners); JSDoc and `@component` are docs.
				"comment",
				// Developer-tooling config that does not change the built artifact: linters, formatters, TypeScript, editor, git hooks, test runners.
				"config",
				// Add, update, or remove dependencies or the lockfile.
				"deps",
				// Visual change to the rendered component without new functionality: layout, colors, spacing, sample assets.
				"design",
				// Markdown docs (README, CHANGELOG, CONTRIBUTING) or in-code docs (JSDoc, `@component`).
				"docs",
				// New user-facing functionality or capability.
				"feat",
				// Bug fix or issue resolution.
				"fix",
				// Urgent fix for a critical production issue on a release or production branch.
				"hotfix",
				// Hand-authored merge commit; git default merge messages bypass commitlint.
				"merge",
				// Performance optimization with no functional change.
				"perf",
				// Removal of dead code, unused files, or obsolete assets with no replacement.
				"prune",
				// Restructuring without behavior change or new features.
				"refactor",
				// Undo of a previous commit.
				"revert",
				// Security vulnerability fix or security enhancement.
				"security",
				// Formatting only (whitespace, indentation, semicolons, code-style rules) — not visual design.
				"style",
				// Throwaway commit (debug toggles, scaffolding) dropped before merge.
				"temp",
				// New or fixed tests.
				"test",
				// Project version or version-related metadata.
				"version",
				// Incomplete real work, squashed before merge.
				"wip",
			],
		],
	},
} as const satisfies UserConfig;

export default CONFIGURATION;
