/**
 * npm-check-updates config: upgrades are offered for all packages, except the versions this package's Svelte 4 /
 * SvelteKit 1 / Vite 4 stack does not accept, which are blocked here at upgrade-suggestion time. These pins hold for
 * the whole v3 line; drop a pin only when the package that imposes it widens its range.
 */

/**
 * Highest accepted version per package: `major` always, `minor` too when the constraint is narrower than a major
 * (or the package is still on `0.x`, where a minor bump is breaking)
 *
 * @type {Readonly<Partial<Record<string, Readonly<{ major: number, minor?: number }>>>>}
 */
const VERSION_PINS = {
	// `@sveltejs/adapter-static` 2.x is the last major that supports `@sveltejs/kit` 1.x
	"@sveltejs/adapter-static": { major: 2 },
	// `@sveltejs/kit` 1.x is the last major that runs on the Vite 4 / `@sveltejs/vite-plugin-svelte` 2 stack used here
	"@sveltejs/kit": { major: 1 },
	// `@sveltejs/package` 2.x is the last major that supports TypeScript 5 (see the `typescript` pin below)
	"@sveltejs/package": { major: 2 },
	// `@vitest/coverage-v8` 0.34.x peers on `vitest` `>=0.32.0 <1` and moves in lockstep with `vitest`
	"@vitest/coverage-v8": { major: 0, minor: 34 },
	// `@eslint/js` 10.x peers on `eslint` `^10.0.0`; `typescript-eslint`, `eslint-plugin-svelte`,
	// `eslint-plugin-perfectionist` and `eslint-plugin-sonarjs` peer on ranges ending at `^10.0.0`
	eslint: { major: 10 },
	// `prettier-plugin-svelte` 3.x is the last major that supports Svelte 4
	"prettier-plugin-svelte": { major: 3 },
	// The component source uses Svelte 4 syntax
	svelte: { major: 4 },
	// SvelteKit 1 writes `.svelte-kit/tsconfig.json` for TypeScript 5 (`ignoreDeprecations: "5.0"`), and
	// `typescript-eslint` accepts `typescript` `<6.1.0`
	typescript: { major: 5 },
	// `@sveltejs/kit` 1.x and `@sveltejs/vite-plugin-svelte` 2.x peer on `vite` `^4.0.0`
	vite: { major: 4 },
	// Vitest 0.34 is the last line that runs on Vite 4
	vitest: { major: 0, minor: 34 },
};

/** @type {import("npm-check-updates").RunOptions} */
const NCU_CONFIG = {
	// Wait at least 2 days after new versions are published before suggesting them (mirrors `minimumReleaseAge` in
	// pnpm-workspace.yaml)
	cooldown: "2d",
	filterResults(packageName, { upgradedVersionSemver }) {
		const PIN = VERSION_PINS[packageName];

		if (PIN == null) return true;

		// Despite ncu's type declaration, `upgradedVersionSemver` is undefined at runtime for complex/non-semver
		// ranges, so the optional chain is required; an unparsable version is let through for manual review
		// eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
		const MAJOR_VERSION = Number.parseInt(upgradedVersionSemver?.major ?? "", 10);
		// eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
		const MINOR_VERSION = Number.parseInt(upgradedVersionSemver?.minor ?? "", 10);

		if (!Number.isFinite(MAJOR_VERSION)) return true;
		if (MAJOR_VERSION !== PIN.major) return MAJOR_VERSION < PIN.major;
		if (PIN.minor == null || !Number.isFinite(MINOR_VERSION)) return true;

		return MINOR_VERSION <= PIN.minor;
	},
};

export default NCU_CONFIG;
