<!--
@component
Playground: hero, install command, live options with a sticky preview, and the generated code example. The
non-default options are mirrored in the URL hash, so a link restores them.
-->

<script lang="ts">
	import { goto } from "$app/navigation";
	import { resolve } from "$app/paths";

	import { onMount } from "svelte";

	import { QRCode } from "#lib/index.js";

	import { BRAND_QR_CODE_PROPS } from "#shared/brand-qr-code.js";
	import ChoicePills from "#playground/ChoicePills.svelte";
	import CodeBlock from "#shared/CodeBlock.svelte";
	import { GITHUB_URL, NPM_URL, PACKAGE_NAME } from "#shared/sample-values.js";
	import InstallTabs from "#playground/InstallTabs.svelte";
	import OptionsPanel from "#playground/OptionsPanel.svelte";
	import PreviewCard from "#playground/PreviewCard.svelte";
	import { buildCodeExample } from "#playground/code-example.js";
	import {
		buildQrCodeProps,
		createDefaultOptions,
		PACKAGE_VERSION_LABELS,
		PACKAGE_VERSIONS,
	} from "#playground/options.js";
	import { decodeOptionsHash, encodeOptionsHash } from "#playground/share.js";

	let isHashRestored = $state(false);
	let options = $state(createDefaultOptions());
	let pageUrl = $state("");

	const QR_CODE_PROPS = $derived(buildQrCodeProps(options));
	const CODE_EXAMPLE = $derived(buildCodeExample(QR_CODE_PROPS, options.packageVersion));
	const OPTIONS_HASH = $derived(encodeOptionsHash(options));
	const SHARE_URL = $derived(pageUrl === "" ? "" : `${pageUrl}${OPTIONS_HASH}`);

	const DESCRIPTION =
		"QR Code generator component for Svelte and SvelteKit, with no dependencies: 51 shapes, gradients, logos, and PNG, JPG, WebP or SVG downloads.";
	const FEATURES = [
		"No dependencies",
		"Pure SVG output",
		"51 module and eye shapes",
		"Gradients and per-eye colors",
		"Centered logo",
		"Download as PNG, JPG, WebP or SVG",
		"SSR-friendly",
	] as const;
	const HASH_UPDATE_DELAY_IN_MS = 300;
	const PACKAGE_VERSION_CHOICES = PACKAGE_VERSIONS.map((packageVersion) => ({
		label: PACKAGE_VERSION_LABELS[packageVersion],
		value: packageVersion,
	}));

	const TITLE = `${PACKAGE_NAME} · QR Code generator for Svelte & SvelteKit`;

	/**
	 * Replaces the URL hash through a shallow SvelteKit navigation: no history entry, no scroll or focus reset, no reload.
	 * @param hash - New hash (`""` removes it).
	 */
	function writeHash(hash: string): void {
		const FRAGMENT = hash.slice(1);

		void goto(FRAGMENT === "" ? resolve("/") : resolve(`/#${FRAGMENT}`), { replace: true, shallow: true });
	}

	/**
	 * Restores the options from the URL hash; a hash naming an element of the page (the skip link target) is left alone.
	 */
	function restoreOptionsFromHash(): void {
		const IS_ELEMENT_TARGET = location.hash !== "" && document.getElementById(location.hash.slice(1)) != null;

		if (IS_ELEMENT_TARGET) return;

		const RESTORED_OPTIONS = decodeOptionsHash(location.hash);

		if (RESTORED_OPTIONS != null) options = RESTORED_OPTIONS;
	}

	function handleHashChange(): void {
		restoreOptionsFromHash();
	}

	function handleEnableDownload(): void {
		options.shouldGenerateDownloadUrl = true;
	}

	function handleReset(): void {
		options = { ...createDefaultOptions(), packageVersion: options.packageVersion };
	}

	$effect(() => {
		if (!isHashRestored) return;

		const HASH = OPTIONS_HASH;
		const HASH_TIMER = setTimeout(() => {
			writeHash(HASH);
		}, HASH_UPDATE_DELAY_IN_MS);

		return () => {
			clearTimeout(HASH_TIMER);
		};
	});

	onMount(() => {
		restoreOptionsFromHash();
		pageUrl = `${location.origin}${location.pathname}`;
		isHashRestored = true;
		window.addEventListener("hashchange", handleHashChange);

		return () => {
			window.removeEventListener("hashchange", handleHashChange);
		};
	});
</script>

<svelte:head>
	<title>{TITLE}</title>
	<meta name="description" content={DESCRIPTION} />
	<meta content={TITLE} property="og:title" />
	<meta content={DESCRIPTION} property="og:description" />
</svelte:head>

<section class="hero">
	<div class="hero-text">
		<h1 class="hero-title">{PACKAGE_NAME}</h1>
		<p class="hero-tagline">QR Code generator for Svelte & SvelteKit, with no dependencies</p>
		<div class="hero-actions">
			<a class="button button-primary" href={NPM_URL} rel="external noopener noreferrer" target="_blank">View on npm</a>
			<a class="button" href={GITHUB_URL} rel="external noopener noreferrer" target="_blank">Star on GitHub</a>
		</div>
		<ul class="feature-list" aria-label="Features">
			{#each FEATURES as feature (feature)}
				<li class="feature">{feature}</li>
			{/each}
		</ul>
	</div>
	<div class="hero-visual">
		<QRCode id="hero-qr-code" title="QR code linking to castlenine.io" {...BRAND_QR_CODE_PROPS} size={240} />
	</div>
</section>

<section class="page-section" aria-labelledby="install-title">
	<h2 id="install-title">Install</h2>
	<p class="section-intro">
		Add the package next to your own <code>svelte</code>, then <code>import QRCode from "{PACKAGE_NAME}";</code>. The
		package version sets both the install command and the <a href="#code-title">code example</a>.
	</p>
	<div class="install-block">
		<ChoicePills
			name="package-version"
			bind:value={options.packageVersion}
			choices={PACKAGE_VERSION_CHOICES}
			label="Package version" />
		<InstallTabs version={options.packageVersion} />
	</div>
</section>

<section class="page-section" aria-labelledby="playground-title">
	<h2 id="playground-title">Playground</h2>
	<p class="section-intro">
		Every option is a prop. Change anything: the preview, the code example and the share link follow.
	</p>
	<div class="workspace">
		<div class="workspace-options">
			<OptionsPanel bind:options />
		</div>
		<div class="workspace-preview">
			<PreviewCard
				qrCodeProps={QR_CODE_PROPS}
				shareUrl={SHARE_URL}
				onEnableDownload={handleEnableDownload}
				onOptionsReset={handleReset} />
		</div>
	</div>
</section>

<section class="page-section" aria-labelledby="code-title">
	<h2 id="code-title">Code example</h2>
	<p class="section-intro">
		For {PACKAGE_VERSION_LABELS[options.packageVersion]}; only the props that differ from their defaults are listed.
	</p>
	<CodeBlock title="App.svelte" code={CODE_EXAMPLE} />
</section>

<style>
	.hero {
		display: grid;
		gap: 2.5rem;
		grid-template-columns: minmax(0, 1fr);
		align-items: center;
		margin-bottom: 4rem;
	}

	.hero-title {
		overflow-wrap: anywhere;
		margin: 0;
		font-size: clamp(2rem, 6vw, 3.75rem);
		font-weight: 800;
		line-height: 1.05;
		letter-spacing: -0.03em;
	}

	.hero-tagline {
		max-width: 36rem;
		margin: 1rem 0 0;
		color: var(--color-text-muted);
		font-size: 1.1875rem;
	}

	.hero-actions {
		display: flex;
		gap: 0.75rem;
		flex-wrap: wrap;
		margin-top: 1.75rem;
	}

	.feature-list {
		display: flex;
		gap: 0.5rem;
		flex-wrap: wrap;
		list-style: none;
		padding: 0;
		margin: 2rem 0 0;
	}

	.feature {
		padding: 0.25rem 0.75rem;
		border: 1px solid var(--color-border-strong);
		border-radius: var(--radius-pill);
		background-color: var(--color-surface);
		color: var(--color-text);
		font-size: 0.8125rem;
	}

	.hero-visual {
		justify-self: center;
		padding: 1.25rem;
		border: 1px solid var(--color-border-strong);
		border-radius: 1.5rem;
		box-shadow:
			0 0 0 6px var(--color-accent-soft),
			0 30px 60px -30px #03a90380;
		background-image:
			radial-gradient(circle at 30% 20%, #03a9034d, transparent 65%),
			radial-gradient(circle at 80% 90%, #03700340, transparent 60%);
	}

	.hero-visual :global(svg) {
		display: block;
		max-width: 100%;
		height: auto;
	}

	.install-block {
		display: flex;
		gap: 1rem;
		flex-direction: column;
		max-width: 48rem;
	}

	.workspace {
		display: grid;
		gap: 1.5rem;
		grid-template-columns: minmax(0, 1fr);
		align-items: start;
	}

	@media (min-width: 960px) {
		.hero {
			grid-template-columns: minmax(0, 1fr) auto;
		}

		.workspace {
			grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr);
		}

		.workspace-preview {
			position: sticky;
			top: 5rem;
		}
	}
</style>
