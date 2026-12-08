<div align="center">

# `@castlenine/svelte-qrcode`

[![npm.badge]][npm] [![download.badge]][download] [![demo.badge]][demo] [![contribution.badge]][contribution]

QR Code generator for Svelte & SvelteKit, with no dependencies
</div>

Try every property in the [**live demo**][demo]: a playground that writes the matching code example as you change the options, and a [gallery][gallery] with every module and anchor shape, plus sample codes for data kinds, sizes, colors, gradients, error correction levels, logos, and downloads.

## Contents

- [Compatibility](#compatibility)
- [Features](#features)
- [Install](#install)
- [Quick Start](#quick-start)
- [Properties](#properties)
  - [Data](#data)
  - [QR code type number](#qr-code-type-number)
  - [Error correction level](#error-correction-level)
  - [Colors](#colors)
  - [Gradients](#gradients)
  - [Shapes](#shapes)
  - [Responsive](#responsive)
  - [QR code size](#qr-code-size)
  - [Centered logo](#centered-logo)
  - [Accessibility and id](#accessibility-and-id)
  - [Downloading the QR code](#downloading-the-qr-code)
- [Events](#events)
- [Styling](#styling)
- [Exports](#exports)
- [Security](#security)
- [Time-based one-time passwords (TOTP)](#time-based-one-time-passwords-totp)
- [Migrating from v2](#migrating-from-v2)
- [Changelog](#changelog)

## Compatibility

| Package version     | Svelte version | Production Branch | Development Branch |
| ------------------- | -------------- | ----------------- | ------------------ |
| `v4.x.y` (`latest`) | Svelte 5       | `master`          | `development`      |
| `v3.x.y` (`legacy`) | Svelte 3/4     | `v3/master`       | `v3/development`   |

## Features

- No runtime dependencies; works in Svelte and SvelteKit (peer dependency `svelte ^3.54.0 || ^4.0.0`).
- SSR-friendly: the SVG markup renders on the server; only the `logoPath` fetch, the download URLs (SVG included), and the events run in the browser, after mount. No event fires during SSR.
- 18 module shapes, 15 anchor (eye) frame shapes, and 18 anchor (eye) ball shapes.
- Linear and radial gradients for the foreground and the background, plus per-anchor colors.
- Centered logo, with the modules behind it removed and error correction raised automatically.
- Download URLs in SVG, PNG, JPG/JPEG, and WebP.
- Every prop is reactive: changing any of them regenerates the code.
- Accessible by default: every SVG has `role="img"` and an `aria-label`.
- Invalid props never throw; they fire a `qrCodeGenerationFailed` event (or `downloadUrlGenerationFailed` for an invalid `downloadUrlFileFormat`). See [Error handling](#error-handling).

## Install

Use your package manager to install:

```bash
npm install --save-dev @castlenine/svelte-qrcode@legacy
```

Svelte 5 projects use v4 instead (`@castlenine/svelte-qrcode`, published as `latest`); see [Compatibility](#compatibility).

## Quick Start

```svelte
<script>
  import QRCode from "@castlenine/svelte-qrcode";
</script>

<QRCode data="Hello world!" />
```

![QR code encoding "Hello world!"](https://github.com/Castlenine/svelte-qrcode/blob/v3/master/readme/sample-hello-world.svg?sanitize=true)

## Properties

The default value of every optional property is exported as `DEFAULT_QR_CODE_PROPS`.

**Scanning:** inverted (light-on-dark) or low-contrast colors, exotic shapes, and large logos can make a QR code harder to read, and inverted codes may not scan with every reader. Keep a strong contrast between the foreground and the background, and test the scan with real phones, at the sizes you use, before publishing a code.

### Data

`data` is the only required property. It is typically a URL to a website or a code used by an application, such as the secret of a [time-based one-time password (TOTP)](#time-based-one-time-passwords-totp) app.

The encoding mode is selected automatically: data made only of digits uses the numeric mode, and data made only of digits, uppercase letters, space, and `$%*+-./:` uses the alphanumeric mode. Both produce smaller QR codes than the byte (UTF-8) mode used for any other data. Data containing a lone UTF-16 surrogate character fails the generation.

Set `shouldPrependUtf8Bom` to `true` to prepend a UTF-8 byte order mark when the data is not pure ASCII; it helps some older scanners.

| Property name          | Type      | Default value | Note         |
| ---------------------- | --------- | ------------- | ------------ |
| `data`                 | `string`  |               | **Required** |
| `shouldPrependUtf8Bom` | `boolean` | `false`       |              |

```svelte
<QRCode data="https://castlenine.io" />

<QRCode data="https://castlenine.io/café" shouldPrependUtf8Bom />
```

### QR code type number

The type number (version), an integer from 1 to 40, determines the QR code's data capacity. The default value `0` selects the smallest type number that fits the data, so setting it is rarely needed. [More details](https://github.com/Castlenine/svelte-qrcode/blob/v3/master/readme/qr-code-type-number.png)

| Property name | Type                              | Default value | Note                                                                  |
| ------------- | --------------------------------- | ------------- | --------------------------------------------------------------------- |
| `typeNumber`  | Integer `number` between 0 and 40 | `0`           | The generation fails when the data does not fit the given type number |

```svelte
<QRCode data="https://castlenine.io" typeNumber={4} />
```

### Error correction level

Error correction restores the data when the QR code is dirty or damaged. A higher level restores more but makes the QR code larger and lowers its data capacity: `Q` or `H` suits codes that may get dirty, `L` a clean environment with a lot of data.

- Level `L`: approx. 7%
- Level `M`: approx. 15%
- Level `Q`: approx. 25%
- Level `H`: approx. 30%

When `errorCorrectionLevel` is not set, it resolves to `"H"` when a logo is set (`logoInBase64` or `logoPath`), so the code stays scannable under the logo, and to `"M"` otherwise.

| Property name          | Type                       | Default value                                    |
| ---------------------- | -------------------------- | ------------------------------------------------ |
| `errorCorrectionLevel` | `"L"`, `"M"`, `"Q"`, `"H"` | `undefined` (`"H"` with a logo, otherwise `"M"`) |

```svelte
<QRCode data="https://castlenine.io" errorCorrectionLevel="L" />

<QRCode data="https://castlenine.io" errorCorrectionLevel="M" />

<QRCode data="https://castlenine.io" errorCorrectionLevel="Q" />

<QRCode data="https://castlenine.io" errorCorrectionLevel="H" />
```

### Colors

Colors accept any CSS color, such as hexadecimal color codes or [CSS color keywords](https://www.w3.org/wiki/CSS/Properties/color/keywords) like `"transparent"` and `"red"`.

`anchorsColors` sets the colors of each anchor (eye) on its own: `topLeft`, `topRight`, and `bottomLeft`, each with an optional `outer` (7×7 frame) and `inner` (3×3 ball) color. They take precedence over `anchorsOuterColor` and `anchorsInnerColor`.

| Property name       | Type            | Default value                                                | Note                                                                                                        |
| ------------------- | --------------- | ------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------- |
| `backgroundColor`   | `string`        | `"#ffffff"`                                                  |                                                                                                             |
| `color`             | `string`        | `"#000000"`                                                  | Applied to the modules and anchors that have no color of their own; ignored for them when `gradient` is set |
| `modulesColor`      | `string`        | Same as `color` property                                     | Ignored when `gradient` is set                                                                              |
| `anchorsOuterColor` | `string`        | `gradient` property if set, otherwise same as `modulesColor` |                                                                                                             |
| `anchorsInnerColor` | `string`        | Same as the anchors outer color                              |                                                                                                             |
| `anchorsColors`     | `AnchorsColors` | `undefined`                                                  | `{ topLeft?, topRight?, bottomLeft? }`, each `{ outer?: string, inner?: string }`                           |

```svelte
<QRCode data="https://castlenine.io" backgroundColor="#009900" color="#ffffff" />

<QRCode data="https://castlenine.io" modulesColor="#1a1a1a" anchorsOuterColor="#d93a00" anchorsInnerColor="#1a1a1a" />
```

![QR code with white modules on a green background](https://github.com/Castlenine/svelte-qrcode/blob/v3/master/readme/sample-colors-1.svg?sanitize=true)

![QR code with near-black modules and anchor balls and orange anchor frames on a white background](https://github.com/Castlenine/svelte-qrcode/blob/v3/master/readme/sample-colors-2.svg?sanitize=true)

```svelte
<script lang="ts">
  import QRCode from "@castlenine/svelte-qrcode";
  import type { AnchorsColors } from "@castlenine/svelte-qrcode";

  const ANCHORS_COLORS: AnchorsColors = {
    topLeft: { outer: "#ff3e00", inner: "#4075a6" },
    topRight: { outer: "#4075a6", inner: "#ff3e00" },
    bottomLeft: { outer: "#009900", inner: "#000000" },
  };
</script>

<QRCode data="https://castlenine.io" anchorsColors={ANCHORS_COLORS} />
```

![QR code with a different color for each anchor](https://github.com/Castlenine/svelte-qrcode/blob/v3/master/readme/sample-anchors-colors.svg?sanitize=true)

### Gradients

`gradient` paints the modules and the anchors; explicit anchor colors (`anchorsOuterColor`, `anchorsInnerColor`, `anchorsColors`) take precedence over it. `backgroundGradient` paints the background instead of `backgroundColor` (the logo background keeps its color).

A gradient is either `"linear"` or `"radial"` and has from two to 100 color stops. `rotationInDegrees` sets the direction of a linear gradient: `0` runs left to right, `90` top to bottom; radial gradients ignore it. `offsetInPercent` places each stop along the gradient and must be between `0` and `100`. A gradient outside these limits fails the generation.

When several QR codes with gradients share a page, set a distinct [`id`](#accessibility-and-id) on each one.

| Property name        | Type       | Default value | Note                                                                                                                                                                                           |
| -------------------- | ---------- | ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `gradient`           | `Gradient` | `undefined`   | `{ type: "linear" \| "radial", colorStops: { color: string, offsetInPercent: number }[], rotationInDegrees?: number }`, with 2 to 100 color stops and each `offsetInPercent` between 0 and 100 |
| `backgroundGradient` | `Gradient` | `undefined`   | Same shape as `gradient`                                                                                                                                                                       |

```svelte
<script lang="ts">
  import QRCode from "@castlenine/svelte-qrcode";
  import type { Gradient } from "@castlenine/svelte-qrcode";

  const GRADIENT: Gradient = {
    type: "linear",
    rotationInDegrees: 45,
    colorStops: [
      { color: "#ff3e00", offsetInPercent: 0 },
      { color: "#4075a6", offsetInPercent: 100 },
    ],
  };

  const BACKGROUND_GRADIENT: Gradient = {
    type: "radial",
    colorStops: [
      { color: "#ffffff", offsetInPercent: 0 },
      { color: "#ffe0d6", offsetInPercent: 100 },
    ],
  };
</script>

<QRCode data="https://castlenine.io" id="my-qr-code" gradient={GRADIENT} />

<QRCode data="https://castlenine.io" id="my-qr-code-background" backgroundGradient={BACKGROUND_GRADIENT} />
```

![QR code with a linear orange-to-blue gradient](https://github.com/Castlenine/svelte-qrcode/blob/v3/master/readme/sample-gradient.svg?sanitize=true)

![QR code with black modules on a radial white-to-peach background gradient](https://github.com/Castlenine/svelte-qrcode/blob/v3/master/readme/sample-background-gradient.svg?sanitize=true)

### Shapes

The QR code has three layers you can shape: the data modules, the outer 7×7 frame of the three anchors (eyes), and the inner 3×3 ball of the anchors. `shape` is a shortcut applied to all three layers; `modulesShape`, `anchorsOuterShape`, and `anchorsInnerShape` override it for their own layer.

`hasBackgroundRoundedEdges` rounds the corners of the QR code background. `hasGappedModules` leaves a gap between the modules; connected shapes lose their bridges.

| Property name               | Type                | Default value            |
| --------------------------- | ------------------- | ------------------------ |
| `shape`                     | `Shape`             | `"square"`               |
| `modulesShape`              | `ModulesShape`      | Same as `shape` property |
| `anchorsOuterShape`         | `AnchorsOuterShape` | Same as `shape` property |
| `anchorsInnerShape`         | `AnchorsInnerShape` | Same as `shape` property |
| `hasBackgroundRoundedEdges` | `boolean`           | `false`                  |
| `hasGappedModules`          | `boolean`           | `false`                  |

| Layer                    | Shape names                                                                                                                                                                                                                                                                     |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `shape` (all layers, 5)  | `"square"`, `"rounded"`, `"extra-rounded"`, `"circle"`, `"leaf"`                                                                                                                                                                                                                |
| `modulesShape` (18)      | `"square"`, `"small-square"`, `"tilted-square"`, `"circle"`, `"small-circle"`, `"connected-circle"`, `"rounded"`, `"extra-rounded"`, `"classy"`, `"classy-rounded"`, `"leaf"`, `"horizontal-bars"`, `"vertical-bars"`, `"diamond"`, `"star"`, `"cross"`, `"sharp"`, `"octagon"` |
| `anchorsOuterShape` (15) | `"square"`, `"rounded"`, `"extra-rounded"`, `"circle"`, `"squircle"`, `"leaf"`, `"leaf-inverted"`, `"single-rounded-corner"`, `"cut-corner"`, `"bubble"`, `"dotted"`, `"dashed"`, `"scalloped"`, `"jagged"`, `"tilted"`                                                         |
| `anchorsInnerShape` (18) | `"square"`, `"rounded"`, `"extra-rounded"`, `"circle"`, `"squircle"`, `"leaf"`, `"leaf-inverted"`, `"single-rounded-corner"`, `"cut-corner"`, `"dots"`, `"clover"`, `"vertical-pills"`, `"horizontal-pills"`, `"diagonal"`, `"pinched"`, `"burst"`, `"jagged"`, `"tilted"`      |

The `"circle"` anchor outer shape is a thin true-circle ring that only scans reliably with the `"circle"` anchor inner shape (`shape="circle"` sets both); with any other inner shape, the component logs a warning that the QR code may not scan. The `"circle"` anchor inner shape is a true circle inside the `"circle"` frame and a slightly squarer disc inside every other frame, for better scanning.

See every shape in the [shape gallery][gallery]. Shapes that look pseudo-random are deterministic: the same props always render the same QR code.

```svelte
<!-- No need to set the shape for `square` (default value) -->
<QRCode data="https://castlenine.io" />

<QRCode data="https://castlenine.io" shape="circle" />

<QRCode data="https://castlenine.io" shape="rounded" />

<QRCode data="https://castlenine.io" modulesShape="classy-rounded" anchorsOuterShape="extra-rounded" anchorsInnerShape="circle" />

<QRCode data="https://castlenine.io" backgroundColor="#f1e9ff" hasBackgroundRoundedEdges />

<QRCode data="https://castlenine.io" hasGappedModules />
```

![QR code with square modules and anchors](https://github.com/Castlenine/svelte-qrcode/blob/v3/master/readme/sample-square.svg?sanitize=true)

![QR code with circle modules and anchors](https://github.com/Castlenine/svelte-qrcode/blob/v3/master/readme/sample-circle.svg?sanitize=true)

![QR code with rounded modules and anchors](https://github.com/Castlenine/svelte-qrcode/blob/v3/master/readme/sample-shapes-rounded.svg?sanitize=true)

![QR code with classy-rounded modules, extra-rounded anchor frames, and circle anchor balls](https://github.com/Castlenine/svelte-qrcode/blob/v3/master/readme/sample-shapes-mixed.svg?sanitize=true)

![QR code with a light purple rounded-corner background](https://github.com/Castlenine/svelte-qrcode/blob/v3/master/readme/sample-rounded-edge.svg?sanitize=true)

![QR code with gaps between the modules](https://github.com/Castlenine/svelte-qrcode/blob/v3/master/readme/sample-gapped-modules.svg?sanitize=true)

### Responsive

With `isResponsive` set to `true`, the QR code adapts to the available space in its parent element (the SVG keeps its `viewBox` and has no `width` or `height` attributes).

| Property name  | Type      | Default value |
| -------------- | --------- | ------------- |
| `isResponsive` | `boolean` | `false`       |

```svelte
<div style="width: 30%; height: 30%;">
  <QRCode data="https://castlenine.io" isResponsive />
</div>
```

### QR code size

`padding` (the quiet zone) is measured in module units; it may be `0`, but the QR code specification recommends `4`. `size`, `width`, and `height` are in pixels. A larger size is easier to scan; when `width` and `height` differ, keep the QR code square-like.

| Property name | Type                   | Default value           | Note                                                    |
| ------------- | ---------------------- | ----------------------- | ------------------------------------------------------- |
| `padding`     | `number` (module unit) | `1` "module unit"       | 1 padding = 1 module unit                               |
| `size`        | `number` (pixel)       | `256` pixels            | Applied to `width` and `height` if they are not defined |
| `width`       | `number` (pixel)       | Same as `size` property |                                                         |
| `height`      | `number` (pixel)       | Same as `size` property |                                                         |

```svelte
<QRCode data="https://castlenine.io" padding={5} size={1000} />

<QRCode data="https://castlenine.io" padding={5} width={1000} height={800} />
```

### Centered logo

Set `logoInBase64` or `logoPath` to add a logo to the center of the QR code; it is scaled to fit and inserted in the generated SVG. Without either, no logo is displayed.

- `logoInBase64` must be a `data:image/…` URL; any other value fails the generation with `qrCodeGenerationFailed`. It takes precedence over `logoPath` and renders immediately, without a fetch.
- `logoPath` is a local path (typically in the static folder) or a URL, fetched in the browser with the Fetch API: an external URL must be CORS-enabled, the response must have an `image/*` content type, and the file is capped at 2 MB.
- The `logoPath` logo may appear after a short delay; set `shouldWaitForLogo` to `true` to hide the QR code until the logo has loaded (or failed to load).
- When the `logoPath` fetch fails (HTTP error, file over 2 MB, or a content type other than `image/*`), the component logs the error with `console.error` and renders the QR code without the logo; no event fires.
- With a logo, the error correction level defaults to `"H"` and the modules behind the logo background are removed (set `shouldRemoveModulesBehindLogo` to `false` to keep them); the anchors are never removed.
- The component logs a `console.warn` when the logo overlaps an anchor, or when it covers more than the safe share of the non-finder modules for the error correction level: 3.5% for `L`, 7.5% for `M`, 12.5% for `Q`, and 15% for `H`.
- `logoSize`, `logoWidth`, and `logoHeight` are percentages of the QR code size; the resulting logo size is rounded up to whole modules.
- Without `logoBackgroundColor`, the logo background matches the QR code background color.

| Property name                   | Type                        | Default value                                         | Note                                                            |
| ------------------------------- | --------------------------- | ----------------------------------------------------- | --------------------------------------------------------------- |
| `logoInBase64`                  | `data:image/…` URL `string` | `""` (no logo)                                        |                                                                 |
| `logoPath`                      | `string`                    | `""` (no logo)                                        |                                                                 |
| `logoBackgroundColor`           | `string`                    | `""` (same as the QR code `backgroundColor` property) |                                                                 |
| `logoPadding`                   | `number` (module unit)      | `1` "module unit"                                     | 1 logoPadding = 1 module unit                                   |
| `logoSize`                      | `number` (percent)          | `15`% of the QR code size                             | Applied to `logoWidth` and `logoHeight` if they are not defined |
| `logoWidth`                     | `number` (percent)          | Same as `logoSize` property                           | Percentage of the QR code width                                 |
| `logoHeight`                    | `number` (percent)          | Same as `logoSize` property                           | Percentage of the QR code height                                |
| `shouldWaitForLogo`             | `boolean`                   | `false`                                               |                                                                 |
| `shouldRemoveModulesBehindLogo` | `boolean`                   | `true`                                                |                                                                 |

```svelte
<!-- Local path -->
<QRCode data="https://castlenine.io" logoPath="/logo/lightning.svg" />

<!-- External URL, with the QR code hidden until the logo has loaded -->
<QRCode data="https://castlenine.io" logoPath="https://upload.wikimedia.org/wikipedia/commons/a/a8/Lightning_bolt_simple.png" shouldWaitForLogo />

<!-- logoInBase64 -->
<QRCode data="https://castlenine.io" logoInBase64="data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIzMiIgaGVpZ2h0PSIzMiIgdmlld0JveD0iMCAwIDI0IDI0Ij48cGF0aCBmaWxsPSJjdXJyZW50Q29sb3IiIGQ9Im0xOC40OTYgMTAuNzA5bC04LjYzNiA4Ljg4Yy0uMjQuMjQ2LS42MzgtLjAzOS0uNDgyLS4zNDVsMy4wNzQtNi4wNjZhLjMuMyAwIDAgMC0uMjY4LS40MzZINS43MThhLjMuMyAwIDAgMS0uMjE0LS41MWw4LjAxLTguMTE1Yy4yMzItLjIzNS42MTguMDIzLjQ4OS4zMjhMMTEuNzA2IDkuODZhLjMuMyAwIDAgMCAuMjguNDE3bDYuMjkxLS4wNzhhLjMuMyAwIDAgMSAuMjIuNTA5Ii8+PC9zdmc+" />

<!-- Logo size, padding, and background color -->
<QRCode data="https://castlenine.io" logoPath="/logo/lightning.svg" logoSize={20} logoPadding={2} logoBackgroundColor="#ff0000" />
```

![QR code with a lightning bolt logo in the center](https://github.com/Castlenine/svelte-qrcode/blob/v3/master/readme/sample-logo.svg?sanitize=true)

### Accessibility and id

The SVG always has `role="img"` and an `aria-label`: the `title` property, or `"QR code"` when `title` is not set, empty, or whitespace only. A non-empty `title` is also rendered as the SVG `<title>`. It accepts at most 512 characters.

`id` sets the `id` of the rendered `<svg>` and prefixes its gradient ids (`<id>-gradient-…`), so codes with gradients on the same page need distinct ids. It must start with a letter followed by letters, digits, `_`, or `-` (at most 64 characters). Without `id`, the SVG has no `id` attribute and its gradient ids are derived from a deterministic hash.

| Property name | Type     | Default value                        | Note                                              |
| ------------- | -------- | ------------------------------------ | ------------------------------------------------- |
| `title`       | `string` | `undefined` (`aria-label="QR code"`) | At most 512 characters                            |
| `id`          | `string` | `undefined` (no `id` attribute)      | `^[A-Za-z][A-Za-z0-9_-]*$`, at most 64 characters |

```svelte
<QRCode data="https://castlenine.io" title="Castlenine website" />

<QRCode id="qr-code-website" data="https://castlenine.io" />
```

### Downloading the QR code

Set `shouldGenerateDownloadUrl` to `true` and listen for the `downloadUrlGenerated` event (`event.detail` is `{ url, fileFormat }`) to get a download URL in the format set by `downloadUrlFileFormat` (`"svg"`, `"png"`, `"jpg"`, `"jpeg"`, or `"webp"`). Use it in an anchor tag whose `download` attribute sets the file name, including the extension matching `downloadUrlFileFormat`.

- The download URL is a `blob:` URL for every format. The previous URL is revoked when a new one is dispatched, when a later generation fails, and when the component is destroyed, so always use the latest URL and never cache old ones.
- If the URL cannot be generated, the `downloadUrlGenerationFailed` event fires with the error message. This includes browsers that cannot encode the requested format, such as Safari with `"webp"`.
- Raster formats (`"png"`, `"jpg"`, `"jpeg"`, `"webp"`) need a browser, and they also work with `isResponsive`.

| Property name               | Type                                          | Default value |
| --------------------------- | --------------------------------------------- | ------------- |
| `shouldGenerateDownloadUrl` | `boolean`                                     | `false`       |
| `downloadUrlFileFormat`     | `"svg"`, `"png"`, `"jpg"`, `"jpeg"`, `"webp"` | `"svg"`       |

```svelte
<script lang="ts">
  import QRCode from "@castlenine/svelte-qrcode";
  import type { DownloadUrlGeneratedDetail } from "@castlenine/svelte-qrcode";

  let downloadUrl = "";

  function handleDownloadUrlGenerated(event: CustomEvent<DownloadUrlGeneratedDetail>) {
    downloadUrl = event.detail.url;
  }

  function handleDownloadUrlGenerationFailed(event: CustomEvent<string>) {
    downloadUrl = "";
    console.error(event.detail);
  }
</script>

<QRCode
  data="https://castlenine.io"
  logoPath="/logo/lightning.svg"
  downloadUrlFileFormat="png"
  shouldGenerateDownloadUrl
  on:downloadUrlGenerated={handleDownloadUrlGenerated}
  on:downloadUrlGenerationFailed={handleDownloadUrlGenerationFailed}
/>

{#if downloadUrl}
  <a href={downloadUrl} download="qr-code.png">Download QR code</a>
{/if}
```

## Events

| Event name                    | `event.detail`                            | Fired when                                                                                                                               |
| ----------------------------- | ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `qrCodeGenerated`             | `{ version, errorCorrectionLevel, mode }` | A QR code is rendered (once per new result); the detail is the encoding actually used                                                    |
| `qrCodeRegeneratedWithLogo`   | `{ version, errorCorrectionLevel, mode }` | Instead of `qrCodeGenerated`, for the first render that includes the logo loaded from `logoPath`                                         |
| `qrCodeGenerationFailed`      | `string` (error message)                  | The QR code could not be generated                                                                                                       |
| `downloadUrlGenerated`        | `{ url, fileFormat }`                     | A download URL is generated, when `shouldGenerateDownloadUrl` is `true`                                                                  |
| `downloadUrlGenerationFailed` | `string` (error message)                  | The download URL could not be generated, or the QR code generation failed after a download URL was dispatched (that URL is then revoked) |

`version` is the resolved type number (1–40), and `mode` is `"numeric"`, `"alphanumeric"`, or `"byte"`.

```svelte
<script lang="ts">
  import QRCode from "@castlenine/svelte-qrcode";
  import type { QrCodeGeneratedDetail } from "@castlenine/svelte-qrcode";

  function handleQrCodeGenerated(event: CustomEvent<QrCodeGeneratedDetail>) {
    console.info(`QR code version ${event.detail.version}, level ${event.detail.errorCorrectionLevel}`);
  }

  function handleQrCodeGenerationFailed(event: CustomEvent<string>) {
    console.error(event.detail);
  }
</script>

<QRCode
  data="https://castlenine.io"
  on:qrCodeGenerated={handleQrCodeGenerated}
  on:qrCodeRegeneratedWithLogo={handleQrCodeGenerated}
  on:qrCodeGenerationFailed={handleQrCodeGenerationFailed}
/>
```

### Error handling

Invalid props never throw. Instead, `qrCodeGenerationFailed` fires with the error message, for example when:

- `data` is empty, too long for a QR code, or contains a lone UTF-16 surrogate character;
- `typeNumber` is too small for the data;
- `id`, `title`, `size`, `width`, `height`, a shape, a gradient, or `logoInBase64` (not a `data:image/…` URL) is invalid.

An invalid `downloadUrlFileFormat` fires `downloadUrlGenerationFailed` instead. Both failures are also logged with `console.error`. A failed `logoPath` fetch fires no event: the QR code renders without the logo (see [Centered logo](#centered-logo)).

## Styling

The published component has no styles of its own: style it through the CSS classes of the rendered SVG elements.

| CSS class                       |
| ------------------------------- |
| `svelte-qrcode-background`      |
| `svelte-qrcode-anchors`         |
| `svelte-qrcode-anchor-outer`    |
| `svelte-qrcode-anchor-inner`    |
| `svelte-qrcode-module`          |
| `svelte-qrcode-logo-background` |
| `svelte-qrcode-logo`            |

Each anchor is a `<g>` group with a `data-position` attribute (`"top-left"`, `"top-right"`, or `"bottom-left"`) that holds its frame and ball paths, so you can style one anchor on its own, for example with `[data-position="top-left"] .svelte-qrcode-anchor-outer`.

## Exports

Besides the component (the default export, also exported as `QRCode`), the package exports:

| Export                                                                                                                                                                                                                                                                                              | Description                                                     |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| `DEFAULT_QR_CODE_PROPS`                                                                                                                                                                                                                                                                             | Frozen object with the default value of every optional property |
| `SHAPES`, `MODULES_SHAPES`, `ANCHORS_OUTER_SHAPES`, `ANCHORS_INNER_SHAPES`                                                                                                                                                                                                                          | Every accepted shape name, per layer                            |
| `DOWNLOAD_FILE_FORMATS`                                                                                                                                                                                                                                                                             | Every accepted `downloadUrlFileFormat` value                    |
| Types: `QrCodeDefaultProps`, `Shape`, `ModulesShape`, `AnchorsOuterShape`, `AnchorsInnerShape`, `Gradient`, `GradientColorStop`, `AnchorsColors`, `AnchorColors`, `ErrorCorrectionLevel`, `EncodingMode`, `TypeNumber`, `DownloadFileFormat`, `QrCodeGeneratedDetail`, `DownloadUrlGeneratedDetail` | TypeScript types of the properties and event details            |

```svelte
<script lang="ts">
  import QRCode, { MODULES_SHAPES } from "@castlenine/svelte-qrcode";
</script>

{#each MODULES_SHAPES as modulesShape (modulesShape)}
  <QRCode data="https://castlenine.io" {modulesShape} title={`QR code with ${modulesShape} modules`} />
{/each}
```

## Security

Every property value injected into the SVG markup (colors, ids, titles, logo URLs, …) is escaped. Version 3.0.0 fixes an injection issue in v2, where color and logo strings were rendered unescaped; upgrade if you pass untrusted values to the component.

## Time-based one-time passwords (TOTP)

Sample URL for a John Doe user on the Acme app:

```svelte
<QRCode data="otpauth://totp/ACME%20Co:john.doe@email.com?secret=HXDMVJECJJWSRB3HWIZR4IFUGFTMXBOZ&issuer=ACME%20Co&algorithm=SHA1&digits=6&period=30" />
```

![QR code encoding a TOTP URL](https://github.com/Castlenine/svelte-qrcode/blob/v3/master/readme/sample-totp.svg?sanitize=true)

## Migrating from v2

Version 3.0.0 adds shapes, gradients, per-anchor colors, and accessibility support, and fixes the raster download with `isResponsive` ([#4][issue-4]), rounded and custom shapes ([#6][issue-6]), reactivity ([#7][issue-7]), and logo scannability ([#8][issue-8]). Some properties have been renamed or removed:

| Old property name            | New property name                                                 | Note                                                                                                                                                       |
| ---------------------------- | ----------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `isJoin`                     | _Removed_                                                         | The modules are always one `<path>`, and each anchor is a `<g>` group with one frame `<path>` and one ball `<path>`: fast, and every shape and color works |
| `haveBackgroundRoundedEdges` | `hasBackgroundRoundedEdges`                                       |                                                                                                                                                            |
| `haveGappedModules`          | `hasGappedModules`                                                |                                                                                                                                                            |
| `waitForLogo`                | `shouldWaitForLogo`                                               |                                                                                                                                                            |
| `dispatchDownloadUrl`        | `shouldGenerateDownloadUrl`                                       |                                                                                                                                                            |
| `shape`                      | `shape`, `modulesShape`, `anchorsOuterShape`, `anchorsInnerShape` | `shape` accepts `"square"`, `"rounded"`, `"extra-rounded"`, `"circle"`, `"leaf"`; each layer can now be set on its own                                     |

| Event                         | Change                                                                            |
| ----------------------------- | --------------------------------------------------------------------------------- |
| `qrCodeGenerated`             | `event.detail` is now `{ version, errorCorrectionLevel, mode }`                   |
| `qrCodeRegeneratedWithLogo`   | `event.detail` is now `{ version, errorCorrectionLevel, mode }`                   |
| `downloadUrlGenerated`        | `event.detail` is now `{ url, fileFormat }` (`fileFormat` added)                  |
| `downloadUrlGenerationFailed` | New: the download URL could not be generated; `event.detail` is the error message |

The CSS classes are now prefixed `svelte-qrcode-*` (`anchors`, `anchor-outer`, `anchor-inner`, and `module` keep their name after the prefix); see [Styling](#styling) for the full list.

Other behavior changes:

- `data` is now required (it has no default value); empty data fails the generation with `qrCodeGenerationFailed`.
- `errorCorrectionLevel` defaults to `"H"` when a logo is set, otherwise to `"M"`.
- `typeNumber` is now honored (v2 ignored it); the generation fails when the data does not fit the requested type number.
- No UTF-8 byte order mark (BOM) is prepended by default (v2 always prepended one for non-ASCII data); set `shouldPrependUtf8Bom` to restore it.
- Raster download URLs are `blob:` URLs, like SVG ones (v2 used data URLs); they are revoked when replaced and when the component is destroyed.
- `padding` may be `0` (v2 clamped it to `1`).
- An invalid `size`, `width`, or `height` fails the generation instead of silently becoming `256`.
- The mask pattern is selected as specified by ISO/IEC 18004, so v3 output differs pixel-wise from v2 while staying standard-compliant.

See the [changelog](CHANGELOG.md) for the full list of changes.

## Changelog

See [CHANGELOG.md](CHANGELOG.md).

[npm]: https://www.npmjs.com/package/@castlenine/svelte-qrcode
[npm.badge]: https://img.shields.io/npm/v/@castlenine/svelte-qrcode
[download]: https://www.npmjs.com/package/@castlenine/svelte-qrcode
[download.badge]: https://img.shields.io/npm/d18m/@castlenine/svelte-qrcode
[demo]: https://svelte-qrcode.castlenine.io
[demo.badge]: https://img.shields.io/static/v1?label=&message=Live+demo&logo=svelte&logoColor=fff&color=ff3e00
[gallery]: https://svelte-qrcode.castlenine.io/gallery
[contribution]: https://github.com/Castlenine/svelte-qrcode
[contribution.badge]: https://img.shields.io/badge/contributions-welcome-green
[issue-4]: https://github.com/Castlenine/svelte-qrcode/issues/4
[issue-6]: https://github.com/Castlenine/svelte-qrcode/issues/6
[issue-7]: https://github.com/Castlenine/svelte-qrcode/issues/7
[issue-8]: https://github.com/Castlenine/svelte-qrcode/issues/8
