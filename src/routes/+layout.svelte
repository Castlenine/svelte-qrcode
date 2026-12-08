<!--
@component
Demo site shell: skip link, header with the site navigation, page content and footer. Also holds the global palette
(CSS custom properties) and base element styles shared by every demo page.
-->

<script lang="ts">
	import type { LayoutProps } from "./$types.js";

	import { page } from "$app/state";
	import { resolve } from "$app/paths";

	import { GITHUB_URL, NPM_URL, PACKAGE_NAME } from "#shared/sample-values.js";

	const { children }: LayoutProps = $props();

	const NAVIGATION_LINKS = [
		{ label: "Playground", routeId: "/" },
		{ label: "Gallery", routeId: "/gallery" },
	] as const;
	const SITE_URL = "https://svelte-qrcode.castlenine.io";

	const CANONICAL_URL = $derived(`${SITE_URL}${page.url.pathname}`);
</script>

<svelte:head>
	<link href={CANONICAL_URL} rel="canonical" />
	<meta name="theme-color" content="#060906" />
	<meta content={PACKAGE_NAME} property="og:site_name" />
	<meta content="website" property="og:type" />
	<meta content={CANONICAL_URL} property="og:url" />
</svelte:head>

<div class="site">
	<a class="skip-link" href="#main-content">Skip to content</a>

	<header class="site-header">
		<div class="site-header-inner">
			<a class="brand" href={resolve("/")}>
				<span class="brand-name">svelte-qrcode</span>
			</a>
			<nav aria-label="Main">
				<ul class="navigation-list">
					{#each NAVIGATION_LINKS as link (link.routeId)}
						<li>
							<a
								class="navigation-link"
								href={resolve(link.routeId)}
								aria-current={page.route.id === link.routeId ? "page" : undefined}>
								{link.label}
							</a>
						</li>
					{/each}
				</ul>
			</nav>
		</div>
	</header>

	<main id="main-content" class="site-main" tabindex="-1">
		{@render children()}
	</main>

	<footer class="site-footer">
		<div class="site-footer-inner">
			<p class="footer-credit">
				<code>{PACKAGE_NAME}</code>
				<span aria-hidden="true">·</span>
				Made by <a href="https://castlenine.io" rel="noopener noreferrer" target="_blank">Alex Castlenine</a>
			</p>
			<ul class="footer-links">
				<li><a href={GITHUB_URL} rel="external noopener noreferrer" target="_blank">GitHub</a></li>
				<li><a href={NPM_URL} rel="external noopener noreferrer" target="_blank">npm</a></li>
			</ul>
		</div>
	</footer>
</div>

<style>
	/** Palette and tokens **/
	:global(:root) {
		--color-background: #060906;
		--color-surface: #0d140d;
		--color-surface-raised: #141d14;
		--color-surface-hover: #1b281b;
		--color-border: #1f2c1f;
		--color-border-strong: #304330;
		--color-code-background: #030503;
		--color-text: #e8f2e8; /* At least 13.4:1 on every surface. */
		--color-text-muted: #9db39d; /* At least 6.8:1 on every surface. */
		--color-accent: #03a903; /* Accent-filled controls; white text only reaches 3.1:1, so they use --color-on-accent. */
		--color-accent-hover: #20c020;
		--color-accent-active: #039403;
		--color-accent-text: #3fd83f; /* Accent for text and links: at least 8.1:1 on every surface. */
		--color-accent-soft: #03a90333;
		--color-on-accent: #060906; /* Text and icons on accent fills: at least 4.9:1 (6.3:1 on --color-accent). */
		--color-focus: #8cf08c; /* At least 10.9:1 on every surface. */
		--color-danger: #ff8a80;
		--color-success: #5fd4c4; /* Teal, so success never reads as the green accent. */
		--color-warning: #f2cc60;
		--font-sans: system-ui, -apple-system, "Segoe UI", roboto, "Helvetica Neue", arial, sans-serif;
		--font-mono: ui-monospace, sfmono-regular, menlo, consolas, "Liberation Mono", monospace;
		--radius-small: 0.5rem;
		--radius-medium: 0.75rem;
		--radius-large: 1rem;
		--radius-pill: 999px;
		--shadow-card: 0 1px 0 #ffffff08 inset, 0 20px 40px -24px #00000099;
		--content-width: 76rem;
	}

	/** Base elements **/
	:global(html) {
		background-color: var(--color-background);
		color-scheme: dark;
	}

	:global(body) {
		margin: 0;
		background-color: var(--color-background);
		color: var(--color-text);
		font-family: var(--font-sans);
		font-size: 1rem;
		line-height: 1.6;
		text-size-adjust: 100%;
	}

	:global(a) {
		color: var(--color-accent-text);
		text-decoration-thickness: 1px;
		text-underline-offset: 0.2em;
	}

	:global(a:hover) {
		color: #ffffff;
	}

	:global(:focus-visible) {
		outline: 2px solid var(--color-focus);
		outline-offset: 2px;
	}

	:global(code) {
		font-family: var(--font-mono);
		font-size: 0.9em;
	}

	:global(h2) {
		margin: 0 0 0.5rem;
		font-size: 1.5rem;
		line-height: 1.25;
		letter-spacing: -0.01em;
	}

	:global(h3) {
		margin: 0 0 0.5rem;
		font-size: 1.125rem;
		line-height: 1.3;
	}

	:global(::selection) {
		background-color: var(--color-accent);
		color: var(--color-on-accent);
	}

	/** Shared utilities **/
	:global(.visually-hidden) {
		position: absolute;
		overflow: hidden;
		clip-path: inset(50%);
		width: 1px;
		height: 1px;
		padding: 0;
		border: 0;
		margin: -1px;
		white-space: nowrap;
	}

	:global(.button) {
		display: inline-flex;
		gap: 0.5rem;
		justify-content: center;
		align-items: center;
		box-sizing: border-box;
		min-height: 2.75rem;
		padding: 0.625rem 1.25rem;
		border: 1px solid var(--color-border-strong);
		border-radius: var(--radius-pill);
		background-color: var(--color-surface-raised);
		color: var(--color-text);
		font: inherit;
		font-size: 0.9375rem;
		font-weight: 600;
		text-decoration: none;
		cursor: pointer;
	}

	:global(.button:hover) {
		border-color: var(--color-accent-text);
		background-color: var(--color-surface-hover);
		color: var(--color-text);
	}

	:global(.button:active) {
		background-color: var(--color-border);
	}

	:global(.button-primary) {
		border-color: transparent;
		background-color: var(--color-accent);
		color: var(--color-on-accent);
	}

	:global(.button-primary:hover) {
		border-color: transparent;
		background-color: var(--color-accent-hover);
		color: var(--color-on-accent);
	}

	:global(.button-primary:active) {
		background-color: var(--color-accent-active);
	}

	:global(.button:disabled) {
		border-color: var(--color-border);
		background-color: var(--color-surface);
		color: var(--color-text-muted);
		cursor: not-allowed;
	}

	:global(.card) {
		box-sizing: border-box;
		border: 1px solid var(--color-border);
		border-radius: var(--radius-large);
		box-shadow: var(--shadow-card);
		background-color: var(--color-surface);
	}

	:global(.page-section) {
		margin-bottom: 3.5rem;
	}

	:global(.section-intro) {
		max-width: 48rem;
		margin: 0 0 1.5rem;
		color: var(--color-text-muted);
	}

	:global(.card-grid) {
		display: grid;
		gap: 1.25rem;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 18.5rem), 1fr));
	}

	/** Form fields **/
	:global(.field) {
		display: grid;
		gap: 0.5rem 1rem;
		grid-template-columns: minmax(0, 1fr);
		align-items: center;
	}

	:global(.field-label) {
		color: var(--color-text);
		font-size: 0.875rem;
		font-weight: 600;
	}

	:global(.field-value) {
		min-width: 3.5rem;
		color: var(--color-accent-text);
		font-family: var(--font-mono);
		font-size: 0.8125rem;
		text-align: right;
	}

	:global(.input) {
		box-sizing: border-box;
		width: 100%;
		min-height: 2.5rem;
		padding: 0.5rem 0.75rem;
		border: 1px solid var(--color-border-strong);
		border-radius: var(--radius-small);
		background-color: var(--color-surface-raised);
		color: var(--color-text);
		font: inherit;
		font-size: 0.9375rem;
	}

	:global(.input:hover) {
		border-color: var(--color-accent-text);
	}

	:global(.input:focus-visible) {
		border-color: var(--color-focus);
		outline-offset: 0;
	}

	:global(.input:disabled) {
		color: var(--color-text-muted);
		cursor: not-allowed;
	}

	@media (min-width: 480px) {
		:global(.field) {
			grid-template-columns: 9.5rem minmax(0, 1fr);
		}
	}

	/** Shell **/
	.site {
		display: flex;
		flex-direction: column;
		min-height: 100vh;
	}

	.skip-link {
		position: absolute;
		top: 0.75rem;
		left: 0.75rem;
		z-index: 10;
		padding: 0.5rem 1rem;
		border-radius: var(--radius-small);
		background-color: var(--color-accent);
		color: var(--color-on-accent);
		font-weight: 600;
		transform: translateY(-200%);
	}

	.skip-link:focus {
		transform: none;
	}

	.site-header {
		position: sticky;
		top: 0;
		z-index: 5;
		border-bottom: 1px solid var(--color-border);
		background-color: #060906e6;
		backdrop-filter: blur(12px);
	}

	.site-header-inner,
	.site-footer-inner {
		display: flex;
		gap: 0.75rem 1.5rem;
		flex-wrap: wrap;
		justify-content: space-between;
		align-items: center;
		box-sizing: border-box;
		width: 100%;
		max-width: var(--content-width);
		padding: 0.75rem 1.25rem;
		margin: 0 auto;
	}

	.brand {
		display: inline-flex;
		gap: 0.625rem;
		align-items: center;
		color: var(--color-text);
		font-weight: 800;
		text-decoration: none;
		letter-spacing: -0.01em;
	}

	.navigation-list {
		display: flex;
		gap: 0.25rem;
		flex-wrap: wrap;
		list-style: none;
		padding: 0;
		margin: 0;
	}

	.navigation-link {
		display: inline-block;
		padding: 0.375rem 0.875rem;
		border-radius: var(--radius-pill);
		color: var(--color-text-muted);
		font-size: 0.9375rem;
		font-weight: 600;
		text-decoration: none;
	}

	.navigation-link:hover {
		background-color: var(--color-surface-raised);
		color: var(--color-text);
	}

	.navigation-link[aria-current="page"] {
		box-shadow: inset 0 0 0 1px var(--color-border-strong);
		background-color: var(--color-accent-soft);
		color: var(--color-text);
	}

	.site-main {
		flex: 1;
		box-sizing: border-box;
		width: 100%;
		max-width: var(--content-width);
		padding: 2.5rem 1.25rem 4rem;
		margin: 0 auto;
	}

	.site-main:focus {
		outline: none;
	}

	.site-footer {
		border-top: 1px solid var(--color-border);
		color: var(--color-text-muted);
		font-size: 0.875rem;
	}

	.footer-credit {
		display: flex;
		gap: 0.5rem;
		flex-wrap: wrap;
		align-items: center;
		margin: 0;
	}

	.footer-links {
		display: flex;
		gap: 1.25rem;
		list-style: none;
		padding: 0;
		margin: 0;
	}

	@media (min-width: 640px) {
		.site-main {
			padding: 3rem 2rem 5rem;
		}

		.site-header-inner,
		.site-footer-inner {
			padding-right: 2rem;
			padding-left: 2rem;
		}
	}

	@media (prefers-reduced-motion: no-preference) {
		:global(html) {
			scroll-behavior: smooth;
		}

		:global(.button),
		.navigation-link {
			transition:
				background-color 150ms ease,
				border-color 150ms ease,
				color 150ms ease;
		}
	}
</style>
