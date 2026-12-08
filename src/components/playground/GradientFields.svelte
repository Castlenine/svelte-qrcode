<!--
@component
Controls of a two-stop gradient: an enable switch, then the type, rotation and both color stops.

&nbsp;

Usage:
```svelte
<GradientFields bind:gradient={options.gradient} idPrefix="gradient" label="Foreground gradient" />
```
-->

<script lang="ts">
	import type { GradientOptions } from "./options.js";

	import ChoicePills from "./ChoicePills.svelte";
	import ColorField from "./ColorField.svelte";
	import { NUMBER_RANGES } from "./options.js";
	import RangeField from "./RangeField.svelte";
	import ToggleField from "./ToggleField.svelte";

	export interface Props {
		/** Prefix of the control ids and radio names; unique per page. **Required.** */
		idPrefix: string;
		/** Visible label of the enable switch. **Required.** */
		label: string;
		/** Gradient controls (bindable). **Required.** */
		gradient: GradientOptions;
		/**
		 * Short explanation shown under the label.
		 * @default ""
		 */
		hint?: string;
	}

	let { idPrefix, label, gradient = $bindable(), hint = "" }: Props = $props();

	const GRADIENT_TYPE_CHOICES = [
		{ label: "Linear", value: "linear" },
		{ label: "Radial", value: "radial" },
	] as const;
</script>

<div class="gradient-fields">
	<ToggleField bind:isChecked={gradient.isEnabled} {hint} {label} />
	{#if gradient.isEnabled}
		<div class="gradient-body">
			<ChoicePills name="{idPrefix}-type" bind:value={gradient.type} choices={GRADIENT_TYPE_CHOICES} label="Type" />
			<RangeField
				id="{idPrefix}-rotation"
				bind:value={gradient.rotationInDegrees}
				label="Rotation"
				range={NUMBER_RANGES.rotationInDegrees}
				unit="°"
				valueText={gradient.type === "radial" ? "n/a" : ""}
				isDisabled={gradient.type === "radial"} />
			<ColorField id="{idPrefix}-start" bind:value={gradient.startColor} label="Start color" />
			<ColorField id="{idPrefix}-end" bind:value={gradient.endColor} label="End color" />
		</div>
	{/if}
</div>

<style>
	.gradient-fields {
		display: flex;
		gap: 1rem;
		flex-direction: column;
	}

	.gradient-body {
		display: flex;
		gap: 1rem;
		flex-direction: column;
		padding: 1rem;
		border: 1px solid var(--color-border);
		border-radius: var(--radius-medium);
		background-color: var(--color-background);
	}
</style>
