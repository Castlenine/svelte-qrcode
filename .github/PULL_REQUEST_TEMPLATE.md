## Description

<!-- What changed and why. Link to relevant context if applicable. -->

## Related Issues

<!-- Reference related issues: "Closes #123", "Fixes #456", or "Related to #789". -->

## Type of Change

- [ ] `build` — Build pipeline and produced artifact: Vite/SvelteKit build config, `svelte-package` output, `publint`, build scripts
- [ ] `chore` — Residual maintenance fitting no other type — never deps, config, or build
- [ ] `ci` — Continuous integration and deployment configuration, workflow scripts, automation
- [ ] `comment` — Non-documentation inline comments (explanations, section banners); JSDoc and `@component` are docs
- [ ] `config` — Developer-tooling config that does not change the built artifact: linters, formatters, TypeScript, editor, git hooks, test runners
- [ ] `deps` — Add, update, or remove dependencies or the lockfile
- [ ] `design` — Visual change to the rendered component without new functionality: layout, colors, spacing, sample assets
- [ ] `docs` — Markdown docs (README, CHANGELOG, CONTRIBUTING) or in-code docs (JSDoc, `@component`)
- [ ] `feat` — New user-facing functionality or capability
- [ ] `fix` — Bug fix of any urgency; security fixes use scope `security` (`fix(security): …`)
- [ ] `perf` — Performance optimization with no functional change
- [ ] `prune` — Removal of dead code, unused files, or obsolete assets with no replacement
- [ ] `refactor` — Restructuring without behavior change or new features
- [ ] `style` — Formatting only (whitespace, indentation, semicolons, code-style rules) — not visual design
- [ ] `test` — New or fixed tests
- [ ] Breaking change — `!` after the type (`feat!: …`), optionally with a `BREAKING CHANGE:` footer

This list covers the common types — see the full [Allowed Commit Types](../CONTRIBUTING.md#allowed-commit-types) table in `CONTRIBUTING.md` for the rest.

## Checklist

- [ ] PR title follows [Conventional Commits](https://www.conventionalcommits.org/) format as enforced by `.commitlintrc.ts`: `<type>(<scope>)!: <subject>` with an allowed type, an optional lowercase scope, `!` only for a breaking change, no trailing period, at most 160 characters (e.g., `feat: add rounded anchor shape`)
- [ ] PR targets `development` (v4) or `v3/development` (v3)
- [ ] Tests added or updated when behavior changes
- [ ] `pnpm check` passes
- [ ] `pnpm test` passes
- [ ] `pnpm lint` passes
- [ ] `pnpm package` succeeds (`svelte-package` + `publint`)
- [ ] `README.md` and `CHANGELOG.md` updated when props or behavior change
- [ ] Svelte 5 runes only; `src/lib/` uses only APIs available at the `svelte ^5.25.6` peer floor (`pnpm lint` enforces it)
- [ ] Rendering changed: the demo `/gallery` codes were scanned with real devices (list them below)
- [ ] Breaking changes are documented (if applicable)

<!-- Devices used for scanning (e.g., "iPhone 15, iOS camera; Pixel 8, Google Lens"). -->

## AI Disclosure

- [ ] AI tools were used in this PR

<!-- If checked, briefly note which tools and models you used and how they helped (e.g., "GitHub Copilot for initial implementation", "Claude for refactoring suggestions"). -->
