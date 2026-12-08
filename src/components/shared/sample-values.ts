/** Repository of the package. */
const GITHUB_URL = "https://github.com/Castlenine/svelte-qrcode";

/** Inline lightning logo from the README, as a `data:` URL for `logoInBase64`. */
const LIGHTNING_LOGO_IN_BASE64 =
	"data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIzMiIgaGVpZ2h0PSIzMiIgdmlld0JveD0iMCAwIDI0IDI0Ij48cGF0aCBmaWxsPSJjdXJyZW50Q29sb3IiIGQ9Im0xOC40OTYgMTAuNzA5bC04LjYzNiA4Ljg4Yy0uMjQuMjQ2LS42MzgtLjAzOS0uNDgyLS4zNDVsMy4wNzQtNi4wNjZhLjMuMyAwIDAgMC0uMjY4LS40MzZINS43MThhLjMuMyAwIDAgMS0uMjE0LS41MWw4LjAxLTguMTE1Yy4yMzItLjIzNS42MTguMDIzLjQ4OS4zMjhMMTEuNzA2IDkuODZhLjMuMyAwIDAgMCAuMjguNDE3bDYuMjkxLS4wNzhhLjMuMyAwIDAgMSAuMjIuNTA5Ii8+PC9zdmc+";

/** Lightning logo served from `static/logo/`, for `logoPath`. */
const LIGHTNING_LOGO_PATH = "/logo/lightning.svg";

/** npm page of the package. */
const NPM_URL = "https://www.npmjs.com/package/@castlenine/svelte-qrcode";

/** Published package name. */
const PACKAGE_NAME = "@castlenine/svelte-qrcode";

/** Data encoded by the gallery and most samples. */
const SAMPLE_DATA = "https://castlenine.io";

/** Time-based one-time password configuration URI from the README. */
const TOTP_DATA =
	"otpauth://totp/ACME%20Co:john.doe@email.com?secret=HXDMVJECJJWSRB3HWIZR4IFUGFTMXBOZ&issuer=ACME%20Co&algorithm=SHA1&digits=6&period=30";

export { GITHUB_URL, LIGHTNING_LOGO_IN_BASE64, LIGHTNING_LOGO_PATH, NPM_URL, PACKAGE_NAME, SAMPLE_DATA, TOTP_DATA };
