<!--
@component
Single-choice radio group of shape tiles; each tile shows a cropped QR code drawn by the component with that shape.

&nbsp;

Usage:
```svelte
<ShapePicker name="modules-shape" bind:value={modulesShape} focus="center" label="Modules" tiles={MODULES_TILES} />
```
-->

<script lang="ts" module>
	import type { ShapeTile } from "./shape-tiles.js";

	export interface Props<T extends string> {
		/** Visible group label. **Required.** */
		label: string;
		/** `name` shared by the radios; unique per page. **Required.** */
		name: string;
		/** Tiles, in display order. **Required.** */
		tiles: readonly ShapeTile<T>[];
		/** Selected value (bindable). **Required.** */
		value: T;
		/**
		 * Part of the code each tile zooms on: the data modules (`center`) or the top-left eye (`corner`).
		 * @default "corner"
		 */
		focus?: "center" | "corner";
	}
</script>

<script lang="ts" generics="T extends string">
	import { QRCode } from "#lib/index.js";

	let { label, name, tiles, value = $bindable(), focus = "corner" }: Props<T> = $props();

	const TILE_DATA = "https://castlenine.io";
	const TILE_SIZE = 200;
</script>

<div class="shape-picker">
	<span id="{name}-label" class="field-label">{label}</span>
	<div class="tile-grid" role="radiogroup" aria-labelledby="{name}-label">
		{#each tiles as tile (tile.value)}
			<label class="tile" class:is-selected={value === tile.value}>
				<input class="tile-input visually-hidden" {name} value={tile.value} type="radio" bind:group={value} />
				<span class="tile-preview" class:is-centered={focus === "center"} aria-hidden="true">
					<QRCode color="#060906" data={TILE_DATA} size={TILE_SIZE} {...tile.qrCodeProps} />
				</span>
				<span class="tile-label">{tile.label}</span>
			</label>
		{/each}
	</div>
</div>

<style>
	.shape-picker {
		display: flex;
		gap: 0.625rem;
		flex-direction: column;
	}

	.tile-grid {
		display: grid;
		gap: 0.5rem;
		grid-template-columns: repeat(auto-fill, minmax(5.75rem, 1fr));
	}

	.tile {
		position: relative;
		display: flex;
		gap: 0.375rem;
		flex-direction: column;
		align-items: center;
		box-sizing: border-box;
		padding: 0.5rem 0.375rem;
		border: 1px solid var(--color-border);
		border-radius: var(--radius-medium);
		background-color: var(--color-surface-raised);
		cursor: pointer;
	}

	.tile:hover {
		border-color: var(--color-accent-text);
		background-color: var(--color-surface-hover);
	}

	.tile.is-selected {
		border-color: var(--color-accent-hover);
		box-shadow: inset 0 0 0 1px var(--color-accent-hover);
		background-color: var(--color-accent-soft);
	}

	.tile-preview {
		position: relative;
		display: block;
		overflow: hidden;
		width: 4rem;
		height: 4rem;
		border-radius: var(--radius-small);
		background-color: #ffffff;
	}

	.tile-preview :global(svg) {
		position: absolute;
		top: 0;
		left: 0;
		display: block;
	}

	.tile-preview.is-centered :global(svg) {
		top: 50%;
		left: 50%;
		transform: translate(-50%, -50%);
	}

	.tile-input:focus-visible + .tile-preview {
		outline: 2px solid var(--color-focus);
		outline-offset: 3px;
	}

	.tile-label {
		overflow-wrap: anywhere;
		max-width: 100%;
		color: var(--color-text-muted);
		font-family: var(--font-mono);
		font-size: 0.6875rem;
		text-align: center;
		line-height: 1.3;
	}

	.tile-input:checked ~ .tile-label {
		color: var(--color-text);
	}
</style>
