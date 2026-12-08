/**
 * npm-check-updates config: upgrades are offered for all packages, except the versions the v4 line's stack
 * (Svelte 5 / SvelteKit 3 / Vite 8) does not accept yet, which are blocked here at upgrade-suggestion time. Drop a pin
 * only when the package that imposes it widens its range.
 *
 * `vitest` and `@vitest/coverage-v8` need no pin: `@vitest/coverage-v8` peers on the exact `vitest` version, so both
 * stay pinned to the same exact version in package.json and are upgraded together.
 */

/**
 * Highest accepted version per package: `major` always, `minor` too when the constraint is narrower than a major
 * (or the package is still on `0.x`, where a minor bump is breaking)
 *
 * @type {Readonly<Partial<Record<string, Readonly<{ major: number, minor?: number }>>>>}
 */
const VERSION_PINS = {
	// `@eslint/js` 10.x peers on `eslint` `^10.0.0`; `typescript-eslint`, `eslint-plugin-svelte`,
	// `eslint-plugin-perfectionist` and `eslint-plugin-sonarjs` peer on ranges ending at `^10.0.0`
	eslint: { major: 10 },
	// `typescript-eslint` peers on `typescript` `<6.1.0`
	typescript: { major: 6, minor: 0 },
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
