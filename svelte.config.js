import adapter from "@sveltejs/adapter-static";
import { vitePreprocess } from "@sveltejs/kit/vite";

/** @type {import("@sveltejs/kit").Config} */
const config = {
	// Consult https://kit.svelte.dev/docs/integrations#preprocessors
	// for more information about preprocessors
	preprocess: vitePreprocess(),

	kit: {
		// The demo (`src/routes/`) is fully prerendered (`src/routes/+layout.ts`) into `build/` and deployed as a static
		// site to Cloudflare (https://svelte-qrcode.castlenine.io) with `pnpm build:cloudflare`. `strict` (the default)
		// fails the build when a route cannot be prerendered. The published package is built by `svelte-package`
		// (`pnpm package`, also run by `pnpm build`).
		adapter: adapter(),

		alias: {
			$components: "src/components",
			$playground: "src/components/playground",
			$routes: "src/routes",
			$shared: "src/components/shared",
			"$test-helpers": "src/test-helpers",
		},

		typescript: {
			/**
			 * SvelteKit 1 writes `importsNotUsedAsValues` and `preserveValueImports` (plus the `ignoreDeprecations`
			 * that silenced them) into `.svelte-kit/tsconfig.json`; TypeScript 5.5+ rejects both options (TS5102).
			 * `tsconfig.json` sets their replacement, `verbatimModuleSyntax`.
			 *
			 * @param {{ compilerOptions?: Record<string, unknown> }} tsconfig - The generated tsconfig, edited in place
			 */
			config(tsconfig) {
				if (tsconfig.compilerOptions == null) {
					throw new Error("svelte.config.js: the tsconfig SvelteKit generated has no compilerOptions");
				}

				delete tsconfig.compilerOptions.importsNotUsedAsValues;
				delete tsconfig.compilerOptions.preserveValueImports;
				delete tsconfig.compilerOptions.ignoreDeprecations;
			},
		},
	},
};

export default config;
