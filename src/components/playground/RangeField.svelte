<!--
@component
Labeled slider with a live value readout.

&nbsp;

Usage:
```svelte
<RangeField id="size" bind:value={size} label="Size" range={{ max: 1024, min: 64, step: 8 }} unit="px" />
```
-->

<script lang="ts">
	import type { NumberRange } from "./options.js";

	/** `id` of the slider, referenced by its label and readout. **Required.** */
	export let id: string;

	/** Visible label. **Required.** */
	export let label: string;

	/** Bounds and step of the slider. **Required.** */
	export let range: NumberRange;

	/** Current value (bindable). **Required.** */
	export let value: number;

	/**
	 * Unit appended to the readout.
	 * @default ""
	 */
	export let unit = "";

	/**
	 * Readout replacing the number (for example "Auto" for 0); also announced as the slider value.
	 * @default ""
	 */
	export let valueText = "";

	/**
	 * Disables the slider.
	 * @default false
	 */
	export let isDisabled = false;
</script>

<div class="field">
	<label for={id} class="field-label">{label}</label>
	<div class="range-control">
		<input
			{id}
			class="range-input"
			type="range"
			disabled={isDisabled}
			min={range.min}
			max={range.max}
			step={range.step}
			aria-valuetext={valueText === "" ? undefined : valueText}
			bind:value />
		<output for={id} class="field-value">{valueText === "" ? `${value}${unit}` : valueText}</output>
	</div>
</div>

<style>
	.range-control {
		display: flex;
		gap: 0.75rem;
		align-items: center;
	}

	.range-input {
		flex: 1;
		min-width: 0;
		height: 1.5rem;
		margin: 0;
		cursor: pointer;
		accent-color: var(--color-accent-hover);
	}

	.range-input:disabled {
		opacity: 0.5;
		cursor: not-allowed;
	}
</style>
