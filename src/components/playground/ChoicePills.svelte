<!--
@component
Single-choice radio group rendered as pills, with a visible group label.

&nbsp;

Usage:
```svelte
<ChoicePills
	name="gradient-type"
	bind:value={type}
	choices={[{ label: "Linear", value: "linear" }, { label: "Radial", value: "radial" }]}
	label="Type" />
```
-->

<script lang="ts" module>
	export interface Props<T extends string> {
		/** Options, in display order. **Required.** */
		choices: readonly { label: string; value: T }[];
		/** Visible group label. **Required.** */
		label: string;
		/** `name` shared by the radios; unique per page. **Required.** */
		name: string;
		/** Selected value (bindable). **Required.** */
		value: T;
	}
</script>

<script lang="ts" generics="T extends string">
	let { choices, label, name, value = $bindable() }: Props<T> = $props();
</script>

<div class="field">
	<span id="{name}-label" class="field-label">{label}</span>
	<div class="pill-list" role="radiogroup" aria-labelledby="{name}-label">
		{#each choices as choice (choice.value)}
			<label class="pill">
				<input class="pill-input visually-hidden" {name} value={choice.value} type="radio" bind:group={value} />
				<span class="pill-text">{choice.label}</span>
			</label>
		{/each}
	</div>
</div>

<style>
	.pill-list {
		display: flex;
		gap: 0.375rem;
		flex-wrap: wrap;
	}

	.pill {
		position: relative;
		cursor: pointer;
	}

	.pill-text {
		display: inline-block;
		padding: 0.3125rem 0.875rem;
		border: 1px solid var(--color-border-strong);
		border-radius: var(--radius-pill);
		background-color: var(--color-surface-raised);
		color: var(--color-text-muted);
		font-size: 0.875rem;
		font-weight: 600;
	}

	.pill:hover .pill-text {
		border-color: var(--color-accent-text);
		color: var(--color-text);
	}

	.pill-input:checked + .pill-text {
		border-color: var(--color-accent-hover);
		background-color: var(--color-accent);
		color: var(--color-on-accent);
	}

	.pill-input:focus-visible + .pill-text {
		outline: 2px solid var(--color-focus);
		outline-offset: 2px;
	}

	@media (prefers-reduced-motion: no-preference) {
		.pill-text {
			transition:
				background-color 150ms ease,
				border-color 150ms ease,
				color 150ms ease;
		}
	}
</style>
