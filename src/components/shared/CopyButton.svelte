<!--
@component
Button that copies `text` to the clipboard, then reads "Copied!" for two seconds (or "Copy failed" when the
clipboard is unavailable).

&nbsp;

Usage:
```svelte
<CopyButton label="Copy code" text={code} />
```
-->

<script lang="ts">
	import { onDestroy } from "svelte";

	export interface Props {
		/** Text written to the clipboard. **Required.** */
		text: string;
		/**
		 * Visible label of the button at rest.
		 * @default "Copy"
		 */
		label?: string;
	}

	const { text, label = "Copy" }: Props = $props();

	let feedback = $state("");

	const FEEDBACK_DURATION_IN_MS = 2000;

	let feedbackTimer: ReturnType<typeof setTimeout> | undefined;

	/**
	 * Shows a feedback label, then restores the resting label after `FEEDBACK_DURATION_IN_MS`.
	 * @param message - Feedback label.
	 */
	function showFeedback(message: string): void {
		clearTimeout(feedbackTimer);
		feedback = message;
		feedbackTimer = setTimeout(() => {
			feedback = "";
		}, FEEDBACK_DURATION_IN_MS);
	}

	async function copyText(): Promise<void> {
		try {
			await navigator.clipboard.writeText(text);
			showFeedback("Copied!");
		} catch (error) {
			console.error("CopyButton: failed to write to the clipboard:", error);
			showFeedback("Copy failed");
		}
	}

	function handleCopy(): void {
		void copyText();
	}

	onDestroy(() => {
		clearTimeout(feedbackTimer);
	});
</script>

<button class="copy-button" type="button" aria-live="polite" onclick={handleCopy}>
	{feedback === "" ? label : feedback}
</button>

<style>
	.copy-button {
		display: inline-flex;
		align-items: center;
		min-height: 2.25rem;
		padding: 0.375rem 0.875rem;
		border: 1px solid var(--color-border-strong);
		border-radius: var(--radius-pill);
		background-color: var(--color-surface-raised);
		color: var(--color-text);
		font: inherit;
		font-size: 0.875rem;
		font-weight: 600;
		white-space: nowrap;
		cursor: pointer;
	}

	.copy-button:hover {
		border-color: var(--color-accent-text);
		background-color: var(--color-surface-hover);
	}

	.copy-button:active {
		background-color: var(--color-border);
	}

	@media (prefers-reduced-motion: no-preference) {
		.copy-button {
			transition:
				background-color 150ms ease,
				border-color 150ms ease;
		}
	}
</style>
