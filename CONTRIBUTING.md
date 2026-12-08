# Contributing to `@castlenine/svelte-qrcode`

Thank you for your interest in contributing!

Whether you are reporting a bug, suggesting a feature, or submitting a pull request, your help is appreciated.

## Prerequisites

| Requirement | Version | Notes |
| - | - | - |
| [Node.js](https://nodejs.org/) | v24.15+ or v26+ | Enforced by `devEngines` in `package.json` (`.nvmrc` pins the exact version for `nvm use`); consumers of the published component only need `svelte ^5.25.6` |
| [pnpm](https://pnpm.io/) | 11.0.0+ | Enforced by `devEngines` in `package.json` — install it yourself, it is not auto-downloaded; use `pnpm install`, never `npm install` or `yarn install` |

`pnpm-workspace.yaml` sets `engineStrict: true` and `minimumReleaseAge: 2880`, so a newly published dependency version cannot be installed until it is two days old.

## Getting Started

1. [Fork](https://github.com/Castlenine/svelte-qrcode/fork) the repository.
2. Clone your fork locally:

   ```shell
   git clone https://github.com/<your-username>/svelte-qrcode.git
   cd svelte-qrcode
   ```

3. Install dependencies:

   ```shell
   pnpm install
   ```

   `pnpm install` generates the SvelteKit types and installs the git hooks — no extra step required. The project's `prepare` script runs `svelte-kit sync`, and `lefthook`'s `postinstall` runs `lefthook install` (skipped when `CI` is set). `lefthook` is the only dependency allowed to run install scripts (`allowBuilds` in `pnpm-workspace.yaml`), and it is excluded from pnpm's side-effects cache, so its hook install runs in every clone. If the hooks are missing, run `pnpm exec lefthook install`; if `.svelte-kit/` is missing, run `pnpm exec svelte-kit sync`.

4. Run the type check, tests, and build to verify your setup:

   ```shell
   pnpm check
   pnpm test
   pnpm build
   ```

5. Start the demo to see the component in action:

   ```shell
   pnpm dev
   ```

## Project Layout

The published package is built from `src/lib/` into `dist/`:

| Path | Contents |
| - | - |
| `src/lib/index.ts` | Package entry; default-exports the component |
| `src/lib/qrcode/QRCode.svelte` | The component |
| `src/lib/qrcode/build.ts` | Turns the props into an encoded QR Code and its rendered SVG |
| `src/lib/qrcode/encoder/` | QR encoder: segments and modes, Reed-Solomon error correction, GF(256) arithmetic, matrix and masks |
| `src/lib/qrcode/render/` | SVG renderer: escaping, module and anchor shapes, gradients, logo |
| `src/lib/qrcode/download.ts`, `fetch-logo.ts`, `defaults.ts`, `types.ts` | Download helper, logo fetching, default prop values, public types |

The demo is never published: `src/routes/` holds the playground (`/`) and `/gallery` (every shape plus the sample codes), with shared demo components in `src/components/`. Test helpers live in `src/test-helpers/`.

Code under `src/` never imports with `../`: use one of the Node `#` subpath imports defined in the `imports` field of `package.json` — `#lib/…`, `#components/…`, `#playground/…`, `#shared/…`, `#test-helpers/…`, `#routes/…` — and keep same-folder imports relative (`./`). Every import path is fully specified, with its `.js` or `.svelte` extension (for example `#lib/qrcode/build.js` for `build.ts`). Inside `src/lib/`, only `#lib` is allowed (plus `#test-helpers` in test files); ESLint enforces it.

The component is written in **Svelte 5** runes only — runes mode is forced for every project file (`compilerOptions.runes`) — and the demo runs on **SvelteKit 3**, configured in `vite.config.ts` (there is no `svelte.config.js`). Because `dist/` ships `.svelte` source that each consumer compiles with their own Svelte 5, code in `src/lib/` must stay valid from the `svelte ^5.25.6` peer floor up: ESLint rejects Svelte APIs newer than 5.25.6 there, and using one means raising the peer floor in the same change. The v3 line (Svelte 3 and 4) lives on `v3/development` / `v3/master` (npm dist-tag `legacy`).

If your change alters the published props or the component's behavior, update the [README](README.md) (and the `readme/*.svg` samples when the rendered output changes) and add an entry to the [CHANGELOG](CHANGELOG.md) in the same pull request.

## Development Workflow

1. Create a branch from the development branch of the release line you target:

   | Base branch | Use for |
   | - | - |
   | `development` | v4, current version (Svelte 5) |
   | `v3/development` | v3, legacy support (Svelte 3/4) |

2. Make your changes, adding or updating tests as needed:
   - `pnpm test` runs Vitest once. Tests are colocated with the source:
     - `*.test.ts` run in Node: encoder test vectors and capacities, renderer geometry, and scannability checks that rasterize the SVG with resvg and decode it with ZXing.
     - `*.svelte.test.ts` run in jsdom with `@testing-library/svelte` and cover the component, the download and logo-fetch helpers, and browser-only demo code. Update props with `rerender` and assert callback props with `vi.fn()` spies: a Svelte 5 component has no `$set` or `$on`.
   - `pnpm test:watch` runs Vitest in watch mode; `pnpm test:coverage` adds v8 coverage.
3. For visual or shape changes, open the demo's `/gallery` page (`pnpm dev`) and scan the codes with real phones — the iOS camera and an Android scanner app. Name the devices you used in your pull request.
4. Push your branch and open a pull request against the development branch you branched from: `development` (v4) or `v3/development` (v3).

## Commit Conventions

This project uses [Conventional Commits](https://www.conventionalcommits.org/) enforced by [Commitlint](https://commitlint.js.org/).

**Format:** `type(scope)!: subject` — the scope is optional and lowercase, `!` marks a breaking change, the subject is non-empty with no trailing period, and the header is at most 160 characters. A body or footer must be separated by a blank line; footer lines are at most 160 characters.

### Allowed Commit Types

| Type | Description |
| - | - |
| `build` | Build pipeline and produced artifact: Vite/SvelteKit build config, `svelte-package` output, `publint`, build scripts |
| `cherry-pick` | Hand-authored cherry-pick commit whose original message is not reused |
| `chore` | Residual maintenance fitting no other type — never deps, config, or build |
| `ci` | Continuous integration and deployment configuration, workflow scripts, automation |
| `comment` | Non-documentation inline comments (explanations, section banners); JSDoc and `@component` are docs |
| `config` | Developer-tooling config that does not change the built artifact: linters, formatters, TypeScript, editor, git hooks, test runners |
| `deps` | Add, update, or remove dependencies or the lockfile |
| `design` | Visual change to the rendered component without new functionality: layout, colors, spacing, sample assets |
| `docs` | Markdown docs (README, CHANGELOG, CONTRIBUTING) or in-code docs (JSDoc, `@component`) |
| `feat` | New user-facing functionality or capability |
| `fix` | Bug fix of any urgency; security fixes use scope `security` (`fix(security): …`) |
| `merge` | Hand-authored merge commit; git default merge messages bypass Commitlint |
| `perf` | Performance optimization with no functional change |
| `prune` | Removal of dead code, unused files, or obsolete assets with no replacement |
| `refactor` | Restructuring without behavior change or new features |
| `revert` | Undo of a previous commit |
| `style` | Formatting only (whitespace, indentation, semicolons, code-style rules) — not visual design |
| `temp` | Throwaway commit (debug toggles, scaffolding) dropped before merge |
| `test` | New or fixed tests |
| `version` | Project version or version-related metadata |
| `wip` | Incomplete real work, squashed before merge |

A breaking change uses any type with `!` before the colon (`feat!: …`, `refactor(lib)!: …`), optionally with a `BREAKING CHANGE: <description>` footer; there is no separate breaking-change type.

## Code Quality

[Lefthook](https://github.com/evilmartians/lefthook) git hooks run automatically: `commit-msg` runs Commitlint, and `pre-commit` runs stylelint and Prettier on style-bearing staged files, then ESLint, Prettier, and markdownlint on the rest. You can also run these tools manually:

| Tool | Command | Purpose |
| - | - | - |
| ESLint | `pnpm lint:fix` | Lint and auto-fix TypeScript, JavaScript, and Svelte |
| Prettier | `pnpm format` | Format all files |
| stylelint | `pnpm stylelint:fix` | Lint and auto-fix CSS and component `<style>` blocks |
| markdownlint | `pnpm markdownlint:fix` | Lint and auto-fix Markdown |
| svelte-check | `pnpm check` | Type-check the codebase, `.svelte` files included |
| Vitest | `pnpm test` (also `pnpm test:watch`, `pnpm test:coverage`) | Run the test suite |
| **All formatters and linters** | `pnpm clean-code` | Run Prettier, ESLint fix, stylelint fix, then markdownlint fix |

### Secret Scanning (optional)

The pre-commit hook also runs [ggshield](https://github.com/GitGuardian/ggshield), GitGuardian's CLI, to scan staged files for secrets (API keys, tokens, credentials) before they reach the repository.

- **Optional:** when `ggshield` is not installed, the hook prints a warning and the commit proceeds.
- **Setup:** [install it](https://docs.gitguardian.com/ggshield-docs/getting-started), then authenticate once with `ggshield auth login` (requires a free GitGuardian account). An installed but unauthenticated `ggshield` fails the scan and blocks the commit.
- **When a secret is found:** the commit is blocked. Remove the secret and rotate it if it was real. For a false positive, run `ggshield secret ignore --last-found` and commit the resulting `.gitguardian.yaml`.

Before opening a pull request, also run `pnpm package` — it builds the package into `dist/` with `svelte-package` and validates the output with `publint`. These are the same checks that run before publishing.

## Pull Requests

- Target the correct branch:

  | Branch | Use for |
  | - | - |
  | `development` | v4, current version (Svelte 5) |
  | `v3/development` | v3, legacy support (Svelte 3/4) |

- Use a descriptive title following the commit convention format (e.g., `feat: add rounded anchor shape`).
- Include a clear description of what changed and why.
- Ensure `pnpm check`, `pnpm test`, `pnpm lint`, and `pnpm package` all pass before requesting a review.
- For rendering changes, say which real devices you scanned the `/gallery` codes with.

## Reporting Issues

- [Report a bug](https://github.com/Castlenine/svelte-qrcode/issues/new?template=bug-report.yml)
- [Request a feature](https://github.com/Castlenine/svelte-qrcode/issues/new?template=feature-request.yml)

## AI Disclosure

Using LLMs, AI agents, or similar tools during development is perfectly fine. What matters is transparency.

As the maintainer, I use AI agents to challenge my own biases, review technical approaches, and for grammar correction.

Being open about this helps everyone understand how the code was written and why we made specific decisions.

If you used AI tools while working on your contribution, please mention it in your pull request. A brief note is enough: for example, which tools and models you used and how they helped (code generation, refactoring suggestions, documentation drafting, etc.).

**This is not about gatekeeping; it is about maintaining a clear and honest record of how the project evolves.**

## License

By contributing, you agree that your contributions will be licensed under the [MIT License](LICENSE).
