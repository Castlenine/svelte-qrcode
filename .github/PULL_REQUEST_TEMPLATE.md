## Description

<!-- What changed and why. Link to relevant context if applicable. -->

## Related Issues

<!-- Reference related issues: "Closes #123", "Fixes #456", or "Related to #789". -->

## Type of Change

- [ ] `BREAKING-CHANGE` — Sole content is a backward-incompatible break; otherwise use `<type>!:` with a `BREAKING CHANGE:` footer
- [ ] `build` — Build pipeline or packaged output (Vite/SvelteKit build config, `svelte-package`, `publint`, build scripts)
- [ ] `chore` — Residual maintenance that fits no other type (never deps, config, or build)
- [ ] `ci` — CI/CD configuration, workflow scripts, or automation
- [ ] `comment` — Non-documentation inline comments (JSDoc and `@component` count as `docs`)
- [ ] `config` — Developer-tooling configuration that does not change the built artifact
- [ ] `deps` — Dependency additions, removals, or updates
- [ ] `design` — Visual change to the rendered component without new functionality
- [ ] `docs` — Markdown or in-code documentation (JSDoc, `@component`)
- [ ] `feat` — New user-facing functionality or capability
- [ ] `fix` — A bug fix or issue resolution
- [ ] `perf` — Performance optimization with no functional change
- [ ] `prune` — Removal of dead code, unused files, or obsolete assets with no replacement
- [ ] `refactor` — Code restructuring without behavior changes
- [ ] `security` — Security vulnerability fixes or enhancements
- [ ] `style` — Code formatting changes (no logic or visual changes)
- [ ] `test` — Adding or improving tests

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
- [ ] Svelte 4 syntax only, valid across the `svelte ^3.54.0 || ^4.0.0` peer range (no runes or snippets)
- [ ] Rendering changed: the demo `/gallery` codes were scanned with real devices (list them below)
- [ ] Breaking changes are documented (if applicable)

<!-- Devices used for scanning (e.g., "iPhone 15, iOS camera; Pixel 8, Google Lens"). -->

## AI Disclosure

- [ ] AI tools were used in this PR

<!-- If checked, briefly note which tools and models you used and how they helped (e.g., "GitHub Copilot for initial implementation", "Claude for refactoring suggestions"). -->
