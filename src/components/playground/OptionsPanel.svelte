<!--
@component
Every playground control, in collapsible groups (Data, Encoding, Shapes, Colors, Eyes, Logo, Layout, Download).

&nbsp;

Usage:
```svelte
<OptionsPanel bind:options />
```
-->

<script lang="ts">
	import type { DataPreset, PlaygroundOptions } from "./options.js";

	import { DOWNLOAD_FILE_FORMATS } from "#lib/index.js";

	import {
		ANCHORS_INNER_SHAPE_TILES,
		ANCHORS_OUTER_SHAPE_TILES,
		createInheritTile,
		MODULES_SHAPE_TILES,
		SHAPE_TILES,
	} from "./shape-tiles.js";
	import {
		ANCHOR_KEYS,
		ANCHOR_LABELS,
		DATA_PRESETS,
		MAX_DATA_LENGTH,
		MAX_TITLE_LENGTH,
		NUMBER_RANGES,
	} from "./options.js";
	import ChoicePills from "./ChoicePills.svelte";
	import ColorField from "./ColorField.svelte";
	import GradientFields from "./GradientFields.svelte";
	import OptionGroup from "./OptionGroup.svelte";
	import OptionalColorField from "./OptionalColorField.svelte";
	import RangeField from "./RangeField.svelte";
	import ShapePicker from "./ShapePicker.svelte";
	import ToggleField from "./ToggleField.svelte";

	export interface Props {
		/** Playground options (bindable). **Required.** */
		options: PlaygroundOptions;
	}

	let { options = $bindable() }: Props = $props();

	const HAS_LOGO = $derived(options.logoSource !== "none");
	const INHERIT_TILE = $derived(createInheritTile(options.shape));

	const ERROR_CORRECTION_CHOICES = [
		{ label: "Auto", value: "auto" },
		{ label: "L · 7%", value: "L" },
		{ label: "M · 15%", value: "M" },
		{ label: "Q · 25%", value: "Q" },
		{ label: "H · 30%", value: "H" },
	] as const;
	const LOGO_SOURCE_CHOICES = [
		{ label: "None", value: "none" },
		{ label: "Static file", value: "path" },
		{ label: "Inline base64", value: "base64" },
	] as const;

	/**
	 * Replaces the data with a preset.
	 * @param preset - Selected preset.
	 */
	function applyPreset(preset: DataPreset): void {
		options.data = preset.data;
	}
</script>

<div class="options-panel">
	<OptionGroup title="Data" summary="What the code encodes, accessible title" isOpen>
		<div class="data-field">
			<div class="data-label-row">
				<label for="option-data" class="field-label">Data</label>
				<span class="data-length">{options.data.length} / {MAX_DATA_LENGTH}</span>
			</div>
			<textarea
				id="option-data"
				class="input data-input"
				maxlength={MAX_DATA_LENGTH}
				rows="3"
				spellcheck="false"
				bind:value={options.data}></textarea>
		</div>
		<div class="preset-row">
			<span id="data-presets-label" class="field-label">Presets</span>
			<div class="preset-list" role="group" aria-labelledby="data-presets-label">
				{#each DATA_PRESETS as preset (preset.label)}
					<button
						class="preset-button"
						type="button"
						aria-pressed={options.data === preset.data}
						onclick={() => applyPreset(preset)}>
						{preset.label}
					</button>
				{/each}
			</div>
		</div>
		<div class="field">
			<label for="option-title" class="field-label">Accessible title</label>
			<input
				id="option-title"
				class="input"
				type="text"
				placeholder="QR code"
				maxlength={MAX_TITLE_LENGTH}
				bind:value={options.title} />
		</div>
		<p class="group-note">Names the code for screen readers; empty uses "QR code".</p>
	</OptionGroup>

	<OptionGroup title="Encoding" summary="Version, error correction, byte order mark">
		<RangeField
			id="option-type-number"
			bind:value={options.typeNumber}
			label="Version"
			range={NUMBER_RANGES.typeNumber}
			valueText={options.typeNumber === 0 ? "Auto" : ""} />
		<ChoicePills
			name="option-error-correction-level"
			bind:value={options.errorCorrectionLevel}
			choices={ERROR_CORRECTION_CHOICES}
			label="Error correction" />
		<p class="group-note">Auto resolves to H with a logo, else M.</p>
		<ToggleField
			bind:isChecked={options.shouldPrependUtf8Bom}
			hint="Helps some older scanners read non-ASCII data"
			label="Prepend UTF-8 byte order mark" />
	</OptionGroup>

	<OptionGroup title="Shapes" summary="51 shapes for modules and eyes" isOpen>
		<ShapePicker
			name="option-shape"
			bind:value={options.shape}
			label="Shape shortcut (all layers)"
			tiles={SHAPE_TILES} />
		<ShapePicker
			name="option-modules-shape"
			bind:value={options.modulesShape}
			focus="center"
			label="Modules"
			tiles={[INHERIT_TILE, ...MODULES_SHAPE_TILES]} />
		<ShapePicker
			name="option-anchors-outer-shape"
			bind:value={options.anchorsOuterShape}
			label="Eye frame (anchors outer)"
			tiles={[INHERIT_TILE, ...ANCHORS_OUTER_SHAPE_TILES]} />
		<ShapePicker
			name="option-anchors-inner-shape"
			bind:value={options.anchorsInnerShape}
			label="Eye ball (anchors inner)"
			tiles={[INHERIT_TILE, ...ANCHORS_INNER_SHAPE_TILES]} />
	</OptionGroup>

	<OptionGroup title="Colors" summary="Foreground, background, overrides, gradients" isOpen>
		<ColorField id="option-color" bind:value={options.color} label="Foreground" />
		<ColorField id="option-background-color" bind:value={options.backgroundColor} label="Background" />
		<h3 class="group-subheading">Overrides</h3>
		<OptionalColorField bind:setting={options.modulesColor} label="Modules color" />
		<OptionalColorField bind:setting={options.anchorsOuterColor} label="Eye frames color" />
		<OptionalColorField bind:setting={options.anchorsInnerColor} label="Eye balls color" />
		<h3 class="group-subheading">Gradients</h3>
		<GradientFields
			bind:gradient={options.gradient}
			hint="Explicit eye colors win over it"
			idPrefix="option-gradient"
			label="Foreground gradient" />
		<GradientFields
			bind:gradient={options.backgroundGradient}
			hint="Replaces the background color"
			idPrefix="option-background-gradient"
			label="Background gradient" />
	</OptionGroup>

	<OptionGroup title="Eyes" summary="Per-eye frame and ball colors">
		{#each ANCHOR_KEYS as anchorKey (anchorKey)}
			<h3 class="group-subheading">{ANCHOR_LABELS[anchorKey]}</h3>
			<OptionalColorField bind:setting={options.anchorsColors[anchorKey].outer} label="Frame" />
			<OptionalColorField bind:setting={options.anchorsColors[anchorKey].inner} label="Ball" />
		{/each}
	</OptionGroup>

	<OptionGroup title="Logo" summary="Centered image">
		<ChoicePills
			name="option-logo-source"
			bind:value={options.logoSource}
			choices={LOGO_SOURCE_CHOICES}
			label="Source" />
		<RangeField
			id="option-logo-size"
			bind:value={options.logoSize}
			label="Logo size"
			range={NUMBER_RANGES.logoSize}
			unit="%"
			isDisabled={!HAS_LOGO} />
		<RangeField
			id="option-logo-padding"
			bind:value={options.logoPadding}
			label="Logo padding"
			range={NUMBER_RANGES.logoPadding}
			isDisabled={!HAS_LOGO} />
		<OptionalColorField
			bind:setting={options.logoBackgroundColor}
			hint="Off: uses the background color"
			label="Logo background" />
		<ToggleField
			bind:isChecked={options.shouldRemoveModulesBehindLogo}
			hint="Off: the modules stay under the logo (may not scan)"
			label="Remove the modules behind the logo"
			isDisabled={!HAS_LOGO} />
		<ToggleField
			bind:isChecked={options.shouldWaitForLogo}
			hint="Static file only: hides the code until the logo loads"
			label="Wait for the logo"
			isDisabled={options.logoSource !== "path"} />
	</OptionGroup>

	<OptionGroup title="Layout" summary="Size, quiet zone, finish">
		<RangeField id="option-size" bind:value={options.size} label="Size" range={NUMBER_RANGES.size} unit="px" />
		<RangeField
			id="option-padding"
			bind:value={options.padding}
			label="Padding (modules)"
			range={NUMBER_RANGES.padding} />
		<ToggleField bind:isChecked={options.hasBackgroundRoundedEdges} label="Rounded background edges" />
		<ToggleField
			bind:isChecked={options.hasGappedModules}
			hint="Connected shapes lose their bridges"
			label="Gapped modules" />
		<ToggleField bind:isChecked={options.isResponsive} hint="Scales the SVG to its container" label="Responsive" />
	</OptionGroup>

	<OptionGroup title="Download" summary="PNG, JPG, WebP or SVG file">
		<ToggleField
			bind:isChecked={options.shouldGenerateDownloadUrl}
			hint="Exposes a blob: URL through bind:downloadUrl"
			label="Generate a download URL" />
		<div class="field">
			<label for="option-download-format" class="field-label">File format</label>
			<select
				id="option-download-format"
				class="input"
				disabled={!options.shouldGenerateDownloadUrl}
				bind:value={options.downloadUrlFileFormat}>
				{#each DOWNLOAD_FILE_FORMATS as fileFormat (fileFormat)}
					<option value={fileFormat}>{fileFormat}</option>
				{/each}
			</select>
		</div>
	</OptionGroup>
</div>

<style>
	.options-panel {
		display: flex;
		gap: 0.75rem;
		flex-direction: column;
	}

	.data-field {
		display: flex;
		gap: 0.5rem;
		flex-direction: column;
	}

	.data-label-row {
		display: flex;
		justify-content: space-between;
		align-items: baseline;
	}

	.data-length {
		color: var(--color-text-muted);
		font-family: var(--font-mono);
		font-size: 0.75rem;
	}

	.data-input {
		resize: vertical;
		min-height: 5rem;
		font-family: var(--font-mono);
		font-size: 0.875rem;
	}

	.preset-row {
		display: flex;
		gap: 0.5rem 1rem;
		flex-wrap: wrap;
		align-items: center;
	}

	.preset-list {
		display: flex;
		gap: 0.375rem;
		flex-wrap: wrap;
	}

	.preset-button {
		padding: 0.3125rem 0.875rem;
		border: 1px solid var(--color-border-strong);
		border-radius: var(--radius-pill);
		background-color: var(--color-surface-raised);
		color: var(--color-text-muted);
		font: inherit;
		font-size: 0.8125rem;
		font-weight: 600;
		cursor: pointer;
	}

	.preset-button:hover {
		border-color: var(--color-accent-text);
		color: var(--color-text);
	}

	.preset-button[aria-pressed="true"] {
		border-color: var(--color-accent-hover);
		background-color: var(--color-accent-soft);
		color: var(--color-text);
	}

	.group-note {
		margin: -0.5rem 0 0;
		color: var(--color-text-muted);
		font-size: 0.8125rem;
	}

	.group-subheading {
		padding-top: 0.75rem;
		border-top: 1px solid var(--color-border);
		margin: 0.5rem 0 -0.25rem;
		color: var(--color-text-muted);
		font-size: 0.75rem;
		font-weight: 700;
		text-transform: uppercase;
		letter-spacing: 0.08em;
	}

	.group-subheading:first-child {
		padding-top: 0;
		border-top: 0;
		margin-top: 0;
	}
</style>
