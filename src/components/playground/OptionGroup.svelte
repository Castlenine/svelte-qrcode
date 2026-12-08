<!--
@component
Collapsible group of playground options (native `<details>`); its content renders only while it is open.

&nbsp;

Usage:
```svelte
<OptionGroup title="Data" summary="Text, URL or any string" isOpen>
	<textarea bind:value={data}></textarea>
</OptionGroup>
```
-->

<script lang="ts">
	import type { Snippet } from "svelte";

	export interface Props {
		/** The group's fields. **Required.** */
		children: Snippet;
		/** Group heading. **Required.** */
		title: string;
		/**
		 * Whether the group is expanded (bindable).
		 * @default false
		 */
		isOpen?: boolean;
		/**
		 * One-line description shown next to the heading.
		 * @default ""
		 */
		summary?: string;
	}

	let { children, title, isOpen = $bindable(false), summary = "" }: Props = $props();
</script>

<details class="option-group" bind:open={isOpen}>
	<summary class="option-group-summary">
		<span class="option-group-heading">
			<span class="option-group-title">{title}</span>
			{#if summary}
				<span class="option-group-description">{summary}</span>
			{/if}
		</span>
		<span class="option-group-chevron" aria-hidden="true"></span>
	</summary>
	{#if isOpen}
		<div class="option-group-body">
			{@render children()}
		</div>
	{/if}
</details>

<style>
	.option-group {
		border: 1px solid var(--color-border);
		border-radius: var(--radius-large);
		background-color: var(--color-surface);
	}

	.option-group[open] {
		border-color: var(--color-border-strong);
	}

	.option-group-summary {
		display: flex;
		gap: 1rem;
		justify-content: space-between;
		align-items: center;
		list-style: none;
		padding: 1rem 1.25rem;
		border-radius: var(--radius-large);
		cursor: pointer;
	}

	.option-group-summary::-webkit-details-marker {
		display: none;
	}

	.option-group-summary:hover {
		background-color: var(--color-surface-raised);
	}

	.option-group-heading {
		display: flex;
		gap: 0.125rem 0.75rem;
		flex-wrap: wrap;
		align-items: baseline;
	}

	.option-group-title {
		color: var(--color-text);
		font-size: 1rem;
		font-weight: 700;
	}

	.option-group-description {
		color: var(--color-text-muted);
		font-size: 0.8125rem;
	}

	.option-group-chevron {
		flex-shrink: 0;
		width: 0.5rem;
		height: 0.5rem;
		border-right: 2px solid var(--color-text-muted);
		border-bottom: 2px solid var(--color-text-muted);
		transform: rotate(45deg);
	}

	.option-group[open] .option-group-chevron {
		transform: rotate(225deg);
	}

	.option-group-body {
		display: flex;
		gap: 1.125rem;
		flex-direction: column;
		padding: 0.5rem 1.25rem 1.375rem;
	}

	@media (prefers-reduced-motion: no-preference) {
		.option-group-chevron {
			transition: transform 150ms ease;
		}
	}
</style>
