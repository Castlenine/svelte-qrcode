<!--
@component
Install command for npm, pnpm, yarn and bun, as an accessible tab list (arrow keys, Home and End move between tabs),
with a copy button. The commands install the selected package version: v3 through the `legacy` dist-tag.

&nbsp;

Usage:
```svelte
<InstallTabs version="v4" />
```
-->

<script lang="ts">
	import type { PackageVersion } from "./options.js";

	import { tick } from "svelte";

	import CopyButton from "#shared/CopyButton.svelte";
	import { PACKAGE_NAME } from "#shared/sample-values.js";

	export interface Props {
		/** Package version the commands install. **Required.** */
		version: PackageVersion;
	}

	interface PackageManager {
		command: string;
		name: string;
	}

	const { version }: Props = $props();

	const tabElements = $state<(HTMLButtonElement | null)[]>([]);

	let selectedIndex = $state(0);

	const PACKAGE_SPECIFIER = $derived(version === "v3" ? `${PACKAGE_NAME}@legacy` : PACKAGE_NAME);
	const PACKAGE_MANAGERS: readonly PackageManager[] = $derived([
		{ command: `npm install --save-dev ${PACKAGE_SPECIFIER}`, name: "npm" },
		{ command: `pnpm add --save-dev ${PACKAGE_SPECIFIER}`, name: "pnpm" },
		{ command: `yarn add --dev ${PACKAGE_SPECIFIER}`, name: "yarn" },
		{ command: `bun add --dev ${PACKAGE_SPECIFIER}`, name: "bun" },
	]);
	const SELECTED_MANAGER = $derived(PACKAGE_MANAGERS[selectedIndex]);

	/**
	 * Selects a tab and moves the focus to it.
	 * @param index - Index of the tab, wrapped around the tab count.
	 */
	async function focusTab(index: number): Promise<void> {
		selectedIndex = (index + PACKAGE_MANAGERS.length) % PACKAGE_MANAGERS.length;
		await tick();
		tabElements[selectedIndex]?.focus();
	}

	/**
	 * Moves between tabs with the arrow, Home and End keys.
	 * @param event - Keyboard event on a tab.
	 */
	function handleTabKeydown(event: KeyboardEvent): void {
		const TARGET_INDEX_BY_KEY: Readonly<Partial<Record<string, number>>> = {
			ArrowLeft: selectedIndex - 1,
			ArrowRight: selectedIndex + 1,
			End: PACKAGE_MANAGERS.length - 1,
			Home: 0,
		};

		const TARGET_INDEX = TARGET_INDEX_BY_KEY[event.key];

		if (TARGET_INDEX == null) return;

		event.preventDefault();
		void focusTab(TARGET_INDEX);
	}

	/**
	 * Selects a tab clicked with the pointer.
	 * @param index - Index of the tab.
	 */
	function selectTab(index: number): void {
		selectedIndex = index;
	}
</script>

<div class="install">
	<div class="install-bar">
		<div class="tab-list" role="tablist" aria-label="Package manager">
			{#each PACKAGE_MANAGERS as manager, index (manager.name)}
				<button
					id="install-tab-{manager.name}"
					class="tab"
					type="button"
					role="tab"
					tabindex={index === selectedIndex ? 0 : -1}
					aria-controls="install-panel"
					aria-selected={index === selectedIndex}
					bind:this={tabElements[index]}
					onclick={() => selectTab(index)}
					onkeydown={handleTabKeydown}>
					{manager.name}
				</button>
			{/each}
		</div>
		<CopyButton text={SELECTED_MANAGER.command} />
	</div>
	<div id="install-panel" class="install-panel" role="tabpanel" aria-labelledby="install-tab-{SELECTED_MANAGER.name}">
		<code class="install-command">
			<span class="install-prompt" aria-hidden="true">$</span>
			{SELECTED_MANAGER.command}
		</code>
	</div>
</div>

<style>
	.install {
		overflow: hidden;
		border: 1px solid var(--color-border);
		border-radius: var(--radius-medium);
		background-color: var(--color-code-background);
	}

	.install-bar {
		display: flex;
		gap: 0.75rem;
		justify-content: space-between;
		align-items: center;
		padding: 0.5rem 0.75rem;
		border-bottom: 1px solid var(--color-border);
		background-color: var(--color-surface);
	}

	.tab-list {
		display: flex;
		gap: 0.25rem;
	}

	.tab {
		padding: 0.3125rem 0.75rem;
		border: 1px solid transparent;
		border-radius: var(--radius-pill);
		background-color: transparent;
		color: var(--color-text-muted);
		font: inherit;
		font-size: 0.875rem;
		font-weight: 600;
		cursor: pointer;
	}

	.tab:hover {
		background-color: var(--color-surface-raised);
		color: var(--color-text);
	}

	.tab[aria-selected="true"] {
		border-color: var(--color-border-strong);
		background-color: var(--color-accent-soft);
		color: var(--color-text);
	}

	.install-panel {
		overflow-x: auto;
		padding: 1rem 1.25rem;
	}

	.install-command {
		color: #e6edf3;
		font-size: 0.875rem;
		white-space: nowrap;
	}

	.install-prompt {
		color: var(--color-text-muted);
		user-select: none;
	}
</style>
