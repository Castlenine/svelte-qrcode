import adapter from "@sveltejs/adapter-static";
import { sveltekit } from "@sveltejs/kit/vite";
import { vitePreprocess } from "@sveltejs/vite-plugin-svelte";

import { configDefaults, coverageConfigDefaults, defineConfig } from "vitest/config";
import { svelteTesting } from "@testing-library/svelte/vite";

const IS_CI = process.env.CI === "true";

const TEST_EXCLUDE = [
	...configDefaults.exclude,
	"node_modules/",
	".svelte-kit/",
	"dist/",
	"*.{idea,git,cache,output,temp,tmp,backup,bak,local,local-backup}*/",
] as const;

const CONFIGURATION = defineConfig({
	plugins: [
		sveltekit({
			// `script: true` strips TypeScript from `<script lang="ts">`, so `svelte-package` ships plain-JS `.svelte` files
			// that any Svelte 5 compiler in the peer range accepts
			preprocess: [vitePreprocess({ script: true })],

			// The demo (`src/routes/`) is fully prerendered (`src/routes/+layout.ts`) into `build/` and deployed as a static
			// site to Cloudflare (https://svelte-qrcode.castlenine.io) with `pnpm build:cloudflare`. `strict` (the default)
			// fails the build when a route cannot be prerendered. The published package is built by `svelte-package` with `pnpm build`.
			adapter: adapter(),

			compilerOptions: {
				// Runes mode is forced for every project file; dependencies in `node_modules` keep their own mode
				runes: ({ filename }) => (filename.split(/[/\\]/).includes("node_modules") ? undefined : true),
			},
		}),
		// Under Vitest only: keeps the @testing-library/svelte packages inlined so they go through the Svelte
		// compiler. Its auto-cleanup setup file is skipped because `test.globals` is on; the DOM cleanup between
		// tests comes from `@testing-library/svelte` itself, which registers it on the global `afterEach`
		svelteTesting(),
	],

	test: {
		globals: true,
		reporters: ["tree"],
		restoreMocks: true,
		unstubGlobals: true,
		silent: false,
		// Off by default; `pnpm test:coverage` passes `--coverage`
		coverage: {
			enabled: false,
			provider: "v8",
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
		// Inline projects inherit the root config (plugins included) and concatenate its arrays, so the root sets no
		// `include` / `exclude`: each project owns its full list
		projects: [
			{
				test: {
					name: "node",
					environment: "node",
					include: ["src/**/*.{test,spec}.ts"],
					exclude: [...TEST_EXCLUDE, "src/**/*.svelte.test.ts"],
				},
			},
			{
				// Component tests render into a DOM; every other suite (e.g. the QR encoder) runs in plain Node
				test: {
					name: "jsdom",
					environment: "jsdom",
					include: ["src/**/*.svelte.test.ts"],
					exclude: [...TEST_EXCLUDE],
				},
			},
		],
	},
});

export default CONFIGURATION;
