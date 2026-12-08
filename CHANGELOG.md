# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [4.0.2] - 2026-12-08

### Fixed

- The README npm badge and link pointed to v4.0.0; the badge now follows the latest version (npm dist-tag `latest`) and the link opens the package's version list

## [4.0.1] - 2026-12-08

### Changed

- The package JavaScript is compiled for an explicit ES2022 target, the Svelte 5 runtime's own floor; the published output is unchanged

## [4.0.0] - 2026-12-08

### Breaking Changes

- Svelte 5 only: the `svelte` peer range is `^5.25.6` (Svelte 5.0.0 to 5.25.5 crash during SSR whenever a component prop is bound). Svelte 3 and 4 projects use v3.x.y, published under the npm dist-tag `legacy`
- Events are replaced by callback props that receive the former `event.detail` directly: `onQrCodeGenerated` and `onQrCodeRegeneratedWithLogo` (`{ version, errorCorrectionLevel, mode }`), `onQrCodeGenerationFailed` (error message), `onDownloadUrlGenerated` (`{ url, fileFormat }`) and `onDownloadUrlGenerationFailed` (error message). `on:` directives no longer work, including in legacy-mode (non-runes) parents
- Turning `shouldGenerateDownloadUrl` off revokes the current download URL (it was kept until the component was destroyed)

### Added

- `bind:downloadUrl` — the current `blob:` download URL, `undefined` until one is issued, reset to `undefined` when a later generation fails or `shouldGenerateDownloadUrl` is turned off
- `loading` snippet, rendered while `shouldWaitForLogo` hides the code, and `failed` snippet, rendered with the error message instead of the code when the generation fails
- Any other attribute (`class`, `style`, `data-*`, `aria-describedby`, event handlers, …) is forwarded to the rendered `<svg>`; the attributes the component sets itself (`id`, `role`, `aria-label`, `xmlns`, `version`, `width`, `height`, `viewBox`) take precedence
- Type exports: `QrCodeProps`, `QrCodeGeneratedCallback`, `QrCodeGenerationFailedCallback`, `DownloadUrlGeneratedCallback` and `DownloadUrlGenerationFailedCallback`
- The demo's code example has a v3/v4 selector

### Changed

- 4.x is published under the npm dist-tag `latest`
- The shipped component is plain JavaScript (TypeScript is stripped at packaging), and every relative import has an explicit extension (`.js`, `.svelte`)
- `exports` declares only the `types` and `svelte` conditions; the `import` condition and the non-standard top-level `import` field are removed (Svelte toolchains resolve the `svelte` condition)
- Internal path aliases are Node `#` subpath imports; consumers are not affected
- The rendered SVG is unchanged: the same props produce the same markup as 3.0.x

### Fixed

- With TypeScript `moduleResolution` `"node16"` or `"nodenext"`, the package's internal type imports resolved to `any`; the component props and exported types are now typed correctly

## [3.0.3] - 2026-12-08

### Fixed

- The README npm badge and link pointed to v3.0.1; the badge now follows the latest v3 version (npm dist-tag `legacy`) and the link opens the package's version list

## [3.0.2] - 2026-12-08

### Fixed

- With TypeScript `moduleResolution` `"node16"` or `"nodenext"`, the package's internal type imports resolved to `any`; every relative import in the package now has an explicit extension (`.js`, `.svelte`), so the component props and exported types are typed correctly

### Changed

- The package's JavaScript is compiled for ES2020 instead of ES6: optional chaining, nullish coalescing, `async` functions, object spread and `**` are no longer downleveled. The shipped `QRCode.svelte` already used ES2020 syntax, so any setup that ran 3.0.1 is unaffected

## [3.0.1] - 2026-12-08

### Fixed

- The package now ships the `src/lib` sources (tests excluded), so the declaration maps (`*.d.ts.map`) resolve and "Go to definition" opens the TypeScript and Svelte source instead of the generated declarations
- The README npm badge now shows the published version

## [3.0.0] - 2026-12-07

### Breaking Changes

- `svelte` peer range narrowed to `^3.54.0 || ^4.0.0` (was `>=3.54.0`) — Svelte 5 projects use v4
- `isJoin` removed — the modules are always a single `<path>`, and each anchor is a `<g data-position>` group with one frame `<path>` and one ball `<path>`, so every shape and color renders at the same speed
- `data` is now required (no default) — empty data fails with `qrCodeGenerationFailed`
- Props renamed: `haveBackgroundRoundedEdges` → `hasBackgroundRoundedEdges`, `haveGappedModules` → `hasGappedModules`, `waitForLogo` → `shouldWaitForLogo`, `dispatchDownloadUrl` → `shouldGenerateDownloadUrl`
- `shape` is now a shortcut for the three shape layers and accepts `"square"`, `"rounded"`, `"extra-rounded"`, `"circle"` and `"leaf"`
- `errorCorrectionLevel` defaults to `"H"` when a logo is set (`logoInBase64` or `logoPath`), otherwise `"M"` ([#8](https://github.com/Castlenine/svelte-qrcode/issues/8))
- Rendered CSS classes are prefixed: `svelte-qrcode-module`, `svelte-qrcode-anchors`, `svelte-qrcode-anchor-outer`, `svelte-qrcode-anchor-inner` (previously `module`, `anchors`, `anchor-outer`, `anchor-inner`), plus the new `svelte-qrcode-background`, `svelte-qrcode-logo-background` and `svelte-qrcode-logo`
- Non-ASCII data no longer gets a UTF-8 byte order mark by default — opt in with `shouldPrependUtf8Bom`
- Raster download URLs (`png`, `jpg`, `jpeg`, `webp`) are `blob:` URLs instead of data URLs; every download URL is revoked when it is replaced, when a later generation fails, and when the component is destroyed
- `typeNumber` is now honored (it was ignored) — generation fails with `qrCodeGenerationFailed` when the data does not fit the requested version
- Invalid `size`, `width` and `height` fail with `qrCodeGenerationFailed` instead of silently falling back to `256`, and invalid `padding`, logo sizes and `logoPadding` fail too; `padding` may now be `0` (previously clamped to `1`)
- `logoInBase64` must be a `data:image/…` URL
- Data containing a lone UTF-16 surrogate fails with `qrCodeGenerationFailed` instead of being silently altered
- Mask selection follows the ISO/IEC 18004 penalty rules, so the output differs from v2 module by module (still standard-compliant)
- `downloadUrlGenerated` detail is now `{ url, fileFormat }`

### Added

- 18 module shapes (`modulesShape`), 15 anchor frame shapes (`anchorsOuterShape`) and 18 anchor ball shapes (`anchorsInnerShape`), including the connected `rounded` look ([#6](https://github.com/Castlenine/svelte-qrcode/issues/6))
- `gradient` (modules and anchors) and `backgroundGradient` — linear with a rotation, or radial, with 2 to 100 color stops
- `anchorsColors` for per-anchor frame and ball colors
- `shouldRemoveModulesBehindLogo` (default `true`) — modules hidden by the logo are no longer drawn
- `shouldPrependUtf8Bom` (default `false`) for older scanners that need a byte order mark
- Numeric and alphanumeric encoding modes — digit-only or uppercase data produces smaller codes
- `id` prop — `<svg>` id and gradient id prefix, so several codes with gradients can share a page
- `title` prop and accessible markup — every `<svg>` has `role="img"` and an `aria-label` (default `"QR code"`)
- `qrCodeGenerated` and `qrCodeRegeneratedWithLogo` details: `{ version, errorCorrectionLevel, mode }`
- `downloadUrlGenerationFailed` event — including browsers that cannot encode the requested format (e.g. WebP in Safari)
- Exports: `DEFAULT_QR_CODE_PROPS`, `MODULES_SHAPES`, `ANCHORS_OUTER_SHAPES`, `ANCHORS_INNER_SHAPES`, `SHAPES`, `DOWNLOAD_FILE_FORMATS` and the public types
- `console.warn` when the logo covers too much of the code for its error correction level or overlaps an anchor, and when the `"circle"` `anchorsOuterShape` is paired with any other `anchorsInnerShape`
- Public demo with a playground, a live code example, and a gallery of every shape and sample codes: <https://svelte-qrcode.castlenine.io>

### Changed

- 3.x is published under the npm dist-tag `legacy` — install it with `@castlenine/svelte-qrcode@legacy`; `latest` is v4, for Svelte 5
- Every prop is reactive: changing any prop regenerates the QR code and its download URL ([#7](https://github.com/Castlenine/svelte-qrcode/issues/7))
- QR encoder rewritten in strict TypeScript and split into encoder (`src/lib/qrcode/encoder/`) and SVG renderer (`src/lib/qrcode/render/`) modules — UTF-8 through `TextEncoder`, iterative Reed-Solomon, GF(256) tables built once
- Logos loaded from `logoPath` are capped at 2 MB, and in-flight fetches are aborted when `logoPath` changes or the component is destroyed

### Fixed

- Raster downloads returned `data:,` with `isResponsive` — the canvas is now sized from `width` and `height` ([#4](https://github.com/Castlenine/svelte-qrcode/issues/4))
- UTF-8 encoding of emoji (surrogate pairs) and of the characters U+0080 and U+0800
- Wrong Reed-Solomon block table for version 15 at level `H`

### Security

- Colors, gradient stop colors and logo URLs were inserted unescaped into the SVG rendered with `{@html}`, allowing markup injection — every interpolated value is now XML-escaped

## [2.3.0] - 2024-10-03

### Changed

- The logo size snaps to whole modules, and `logoPadding` is measured in modules
- `qrCodeGenerationFailed` receives the message of the underlying error, and errors raised before the component is mounted are dispatched once it mounts

### Fixed

- `logoHeight` was computed from the QR code width and `logoWidth`

## [2.2.0] - 2024-04-30

### Added

- `haveGappedModules` to leave a gap between modules

## [2.1.0] - 2024-04-30

### Breaking Changes

- `dispatchDownloadLink` renamed to `dispatchDownloadUrl`, and the `downloadLinkGenerated` event renamed to `downloadUrlGenerated`

### Added

- `haveBackgroundRoundedEdges` to round the corners of the background

## [2.0.0] - 2024-04-29

### Breaking Changes

- Props renamed: `content` → `data`, `errorCorrection` → `errorCorrectionLevel`, `base64Image` → `logoInBase64`, `logoWidth` → `logoSize` (now applied to the new `logoWidth` and `logoHeight`)

### Added

- `typeNumber`
- `modulesColor`, `anchorsOuterColor` and `anchorsInnerColor`, falling back to `color`
- `shape` (`"square"` or `"circle"`)
- `isJoin` to render the code as a single path
- `width` and `height`, falling back to `size`
- `waitForLogo` to hide the code until the logo has loaded
- Download in `svg`, `png`, `jpg`, `jpeg` or `webp` with `downloadUrlFileFormat`
- `qrCodeGenerated`, `qrCodeRegeneratedWithLogo` and `qrCodeGenerationFailed` events

### Changed

- QR code generation errors are caught instead of breaking the component
- Higher data length limit

## [1.3.0] - 2024-04-27

### Added

- `base64Image` to pass the logo as a base64 image without fetching it

## [1.2.0] - 2024-04-26

### Added

- Centered logo: `logoPath`, `logoWidth`, `logoPadding` and `logoBackgroundColor`
- Download link: `dispatchDownloadLink` and the `downloadLinkGenerated` event

## [1.1.0] - 2023-09-09

### Changed

- Default `errorCorrection` changed to `"M"`

## [1.0.0] - 2023-09-05

### Added

- `QRCode` component with no dependencies: `content`, `errorCorrection`, `size`, `padding`, `color`, `backgroundColor` and `isResponsive`

[4.0.2]: https://github.com/Castlenine/svelte-qrcode/compare/v4.0.1...v4.0.2
[4.0.1]: https://github.com/Castlenine/svelte-qrcode/compare/v4.0.0...v4.0.1
[4.0.0]: https://github.com/Castlenine/svelte-qrcode/compare/v3.0.1...v4.0.0
[3.0.3]: https://github.com/Castlenine/svelte-qrcode/compare/v3.0.2...v3.0.3
[3.0.2]: https://github.com/Castlenine/svelte-qrcode/compare/v3.0.1...v3.0.2
[3.0.1]: https://github.com/Castlenine/svelte-qrcode/compare/v3.0.0...v3.0.1
[3.0.0]: https://github.com/Castlenine/svelte-qrcode/compare/v2.3.0...v3.0.0
[2.3.0]: https://github.com/Castlenine/svelte-qrcode/compare/v2.2.0...v2.3.0
[2.2.0]: https://github.com/Castlenine/svelte-qrcode/compare/v2.1.0...v2.2.0
[2.1.0]: https://github.com/Castlenine/svelte-qrcode/compare/v2.0.0...v2.1.0
[2.0.0]: https://github.com/Castlenine/svelte-qrcode/compare/v1.3.0...v2.0.0
[1.3.0]: https://github.com/Castlenine/svelte-qrcode/compare/v1.2.0...v1.3.0
[1.2.0]: https://github.com/Castlenine/svelte-qrcode/compare/v1.1.0...v1.2.0
[1.1.0]: https://github.com/Castlenine/svelte-qrcode/compare/v1.0.0...v1.1.0
[1.0.0]: https://github.com/Castlenine/svelte-qrcode/releases/tag/v1.0.0
