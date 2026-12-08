<!--
@component
Color override that can be switched off: a switch enabling the override and the color picker it controls.

&nbsp;

Usage:
```svelte
<OptionalColorField bind:setting={modulesColor} label="Modules color" />
```
-->

<script lang="ts">
	import type { OptionalColor } from "./options.js";

	import ToggleField from "./ToggleField.svelte";

	export interface Props {
		/** Visible label of the switch. **Required.** */
		label: string;
		/** Switch state and color (bindable). **Required.** */
		setting: OptionalColor;
		/**
		 * Short explanation shown under the label.
		 * @default ""
		 */
		hint?: string;
	}

	let { label, setting = $bindable(), hint = "" }: Props = $props();
</script>

<div class="optional-color">
	<ToggleField bind:isChecked={setting.isEnabled} {hint} {label} />
	<label class="color-control" class:is-disabled={!setting.isEnabled}>
		<span class="visually-hidden">{label}</span>
		<input
			class="color-input"
			type="color"
			disabled={!setting.isEnabled}
			defaultValue={setting.value}
			bind:value={setting.value} />
		<span class="color-hex">{setting.value}</span>
	</label>
</div>

<style>
	.optional-color {
		display: flex;
		gap: 0.5rem 1rem;
		flex-wrap: wrap;
		justify-content: space-between;
		align-items: center;
	}

	.color-control {
		display: inline-flex;
		gap: 0.625rem;
		align-items: center;
	}

	.color-control.is-disabled {
		opacity: 0.45;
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

	.color-input:disabled {
		cursor: not-allowed;
	}

	.color-hex {
		min-width: 4.5rem;
		color: var(--color-text-muted);
		font-family: var(--font-mono);
		font-size: 0.8125rem;
	}
</style>
