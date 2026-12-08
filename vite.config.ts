import { sveltekit } from "@sveltejs/kit/vite";

import { configDefaults, coverageConfigDefaults, defineConfig } from "vitest/config";
import { svelteTesting } from "@testing-library/svelte/vite";

const IS_CI = process.env.CI === "true";

const CONFIGURATION = defineConfig({
	plugins: [
		sveltekit(),
		// Under Vitest only: keeps the @testing-library/svelte packages inlined so they go through the Svelte
		// compiler. Its auto-cleanup setup file is skipped because `test.globals` is on; the DOM cleanup between
		// tests comes from `@testing-library/svelte` itself, which registers it on the global `afterEach`
		svelteTesting(),
	],

	resolve: {
		// Component tests must mount Svelte's client runtime, not its SSR build. Vite 4 starts from an empty
		// `resolve.conditions`, which `svelteTesting()` only edits when a `node` condition is already listed,
		// so the `browser` condition is set here for Vitest runs only
		conditions: process.env.VITEST == null ? [] : ["browser"],
	},

	test: {
		globals: true,
		reporters: ["verbose"],
		restoreMocks: true,
		unstubGlobals: true,
		silent: false,
		include: ["src/**/*.{test,spec}.ts", "src/**/*.svelte.test.ts"],
		environment: "node",
		// Component tests render into a DOM; every other suite (e.g. the QR encoder) runs in plain Node.
		// Leave `environmentOptions.jsdom.console` and `.userAgent` unset: with them, Vitest 0.34 calls
		// `VirtualConsole#sendTo` and `ResourceLoader`, which jsdom 27+ and 30+ no longer provide
		environmentMatchGlobs: [["**/*.svelte.test.ts", "jsdom"]],
		exclude: [
			...configDefaults.exclude,
			"node_modules/",
			".svelte-kit/",
			"dist/",
			"*.{idea,git,cache,output,temp,tmp,backup,bak,local,local-backup}*/",
		],
		// Off by default; `pnpm test:coverage` passes `--coverage`
		coverage: {
			enabled: false,
			provider: "v8",
			// Vitest 0.34 reports only the files a test loaded unless `all` is set; list every published source file
			all: true,
			include: ["src/lib/**/*.{ts,svelte}"],
			// CI only needs the plain-text summary in logs; local runs keep json + html for browsing
			reporter: IS_CI ? ["text"] : ["text", "json", ["html", { subdir: "html" }]],
			reportOnFailure: true,
			reportsDirectory: "./test-results-vitest",
			exclude: [
				...coverageConfigDefaults.exclude,
				"src/**/*.d.ts",
				"*.{idea,git,cache,output,temp,tmp,backup,bak,local,local-backup}*/",
			],
		},
	},
});

export default CONFIGURATION;
