<!--
@component
Page heading: an eyebrow label, the `<h1>` title and an introduction paragraph.

&nbsp;

Usage:
```svelte
<PageHeader title="Every shape" eyebrow="Gallery">Scan each code with your phone.</PageHeader>
```

&nbsp;

@slot default {} - Introduction paragraph content.
-->

<script lang="ts">
	/** Text of the `<h1>`. **Required.** */
	export let title: string;

	/**
	 * Small label shown above the title.
	 * @default ""
	 */
	export let eyebrow = "";
</script>

<header class="page-header">
	{#if eyebrow}
		<p class="page-eyebrow">{eyebrow}</p>
	{/if}
	<h1 class="page-title">{title}</h1>
	{#if $$slots.default}
		<p class="page-lead"><slot></slot></p>
	{/if}
</header>

<style>
	.page-header {
		max-width: 48rem;
		margin-bottom: 2.5rem;
	}

	.page-eyebrow {
		margin: 0 0 0.5rem;
		color: var(--color-accent-text);
		font-size: 0.8125rem;
		font-weight: 700;
		text-transform: uppercase;
		letter-spacing: 0.08em;
	}

	.page-title {
		margin: 0;
		font-size: clamp(2rem, 5vw, 3rem);
		font-weight: 800;
		line-height: 1.1;
		letter-spacing: -0.02em;
	}

	.page-lead {
		margin: 1rem 0 0;
		color: var(--color-text-muted);
		font-size: 1.0625rem;
	}
</style>
