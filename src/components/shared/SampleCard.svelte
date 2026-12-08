<!--
@component
Card presenting one or more rendered samples with a monospace caption and an optional note.

&nbsp;

Usage:
```svelte
<SampleCard caption={`modulesShape="star"`} note="May not scan with every scanner.">
	<QRCode title="QR code with star modules" data="https://castlenine.io" modulesShape="star" />
</SampleCard>
```

&nbsp;

@slot default {} - The rendered sample(s); each `QRCode` names itself through its `title` prop.
@slot caption {} - Caption content, replacing `caption` (for links and other markup).
-->

<script lang="ts">
	/**
	 * Caption shown under the sample, in a monospace font.
	 * @default ""
	 */
	export let caption = "";

	/**
	 * Warning shown under the caption (for example "May not scan…").
	 * @default ""
	 */
	export let note = "";

	/**
	 * Stretches the stage to the card width instead of centering the sample.
	 * @default false
	 */
	export let isWide = false;
</script>

<figure class="sample-card">
	<div class="sample-stage" class:is-wide={isWide}>
		<slot></slot>
	</div>
	<figcaption class="sample-caption">
		<slot name="caption">
			<code>{caption}</code>
		</slot>
		{#if note}
			<span class="sample-note">{note}</span>
		{/if}
	</figcaption>
</figure>

<style>
	.sample-card {
		display: flex;
		flex-direction: column;
		border: 1px solid var(--color-border);
		border-radius: var(--radius-large);
		margin: 0;
		background-color: var(--color-surface);
	}

	.sample-stage {
		display: flex;
		gap: 1rem;
		flex: 1;
		flex-wrap: wrap;
		justify-content: center;
		align-items: center;
		padding: 1.25rem;
	}

	.sample-stage.is-wide {
		display: block;
	}

	.sample-stage :global(svg) {
		max-width: 100%;
		height: auto;
	}

	.sample-caption {
		display: flex;
		overflow-wrap: anywhere;
		gap: 0.375rem;
		flex-direction: column;
		padding: 0.75rem 1rem;
		border-top: 1px solid var(--color-border);
		color: var(--color-text);
		font-size: 0.875rem;
		text-align: center;
	}

	.sample-note {
		color: var(--color-warning);
		font-size: 0.8125rem;
	}
</style>
