<!--
@component
Labeled native color picker with its hex value beside it.

&nbsp;

Usage:
```svelte
<ColorField id="color" bind:value={color} label="color" />
```
-->

<script lang="ts">
	export interface Props {
		/** `id` of the color input, referenced by its label. **Required.** */
		id: string;
		/** Visible label. **Required.** */
		label: string;
		/** Current `#rrggbb` color (bindable). **Required.** */
		value: string;
	}

	let { id, label, value = $bindable() }: Props = $props();
</script>

<div class="field">
	<label for={id} class="field-label">{label}</label>
	<div class="color-control">
		<input {id} class="color-input" type="color" defaultValue={value} bind:value />
		<span class="color-hex" aria-hidden="true">{value}</span>
	</div>
</div>

<style>
	.color-control {
		display: inline-flex;
		gap: 0.625rem;
		align-items: center;
	}

	.color-input {
		box-sizing: border-box;
		width: 2.75rem;
		height: 2rem;
		padding: 0.125rem;
		border: 1px solid var(--color-border-strong);
		border-radius: var(--radius-small);
		background-color: var(--color-surface-raised);
		cursor: pointer;
	}

	.color-input:hover {
		border-color: var(--color-accent-text);
	}

	.color-hex {
		color: var(--color-text-muted);
		font-family: var(--font-mono);
		font-size: 0.8125rem;
	}
</style>
