<!--
@component
Switch built on a native checkbox, with its label beside it and an optional hint below.

&nbsp;

Usage:
```svelte
<ToggleField bind:isChecked={hasGappedModules} hint="Adds a gap between modules" label="Gapped modules" />
```
-->

<script lang="ts">
	export interface Props {
		/** Visible label. **Required.** */
		label: string;
		/**
		 * Whether the switch is on (bindable).
		 * @default false
		 */
		isChecked?: boolean;
		/**
		 * Short explanation shown under the label.
		 * @default ""
		 */
		hint?: string;
		/**
		 * Disables the switch.
		 * @default false
		 */
		isDisabled?: boolean;
	}

	let { label, isChecked = $bindable(false), hint = "", isDisabled = false }: Props = $props();
</script>

<label class="toggle" class:is-disabled={isDisabled}>
	<input
		class="toggle-input visually-hidden"
		type="checkbox"
		role="switch"
		disabled={isDisabled}
		bind:checked={isChecked} />
	<span class="toggle-track" aria-hidden="true"></span>
	<span class="toggle-text">
		<span class="toggle-label">{label}</span>
		{#if hint}
			<span class="toggle-hint">{hint}</span>
		{/if}
	</span>
</label>

<style>
	.toggle {
		position: relative;
		display: inline-flex;
		gap: 0.75rem;
		align-items: flex-start;
		cursor: pointer;
	}

	.toggle.is-disabled {
		opacity: 0.55;
		cursor: not-allowed;
	}

	.toggle-track {
		position: relative;
		flex-shrink: 0;
		box-sizing: border-box;
		width: 2.5rem;
		height: 1.5rem;
		border: 1px solid var(--color-border-strong);
		border-radius: var(--radius-pill);
		background-color: var(--color-surface-raised);
	}

	.toggle-track::after {
		content: "";
		position: absolute;
		top: 0.1875rem;
		left: 0.1875rem;
		width: 1rem;
		height: 1rem;
		border-radius: 50%;
		background-color: var(--color-text-muted);
	}

	.toggle:hover .toggle-track {
		border-color: var(--color-accent-text);
	}

	.toggle-input:checked + .toggle-track {
		border-color: var(--color-accent-hover);
		background-color: var(--color-accent);
	}

	.toggle-input:checked + .toggle-track::after {
		background-color: var(--color-on-accent);
		transform: translateX(1rem);
	}

	.toggle-input:focus-visible + .toggle-track {
		outline: 2px solid var(--color-focus);
		outline-offset: 2px;
	}

	.toggle-text {
		display: flex;
		flex-direction: column;
		padding-top: 0.0625rem;
	}

	.toggle-label {
		color: var(--color-text);
		font-size: 0.875rem;
		font-weight: 600;
		line-height: 1.4;
	}

	.toggle-hint {
		color: var(--color-text-muted);
		font-size: 0.8125rem;
		line-height: 1.4;
	}

	@media (prefers-reduced-motion: no-preference) {
		.toggle-track,
		.toggle-track::after {
			transition:
				background-color 150ms ease,
				transform 150ms ease;
		}
	}
</style>
