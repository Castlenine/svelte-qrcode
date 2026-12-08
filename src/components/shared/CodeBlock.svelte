<!--
@component
Syntax-highlighted, read-only code block with a title bar and a copy button.

&nbsp;

Usage:
```svelte
<CodeBlock title="App.svelte" code={snippet} />
```
-->

<script lang="ts">
	import CopyButton from "./CopyButton.svelte";
	import { highlightSvelteCode } from "./highlight-svelte-code.js";

	export interface Props {
		/** Source code to display and copy. **Required.** */
		code: string;
		/**
		 * File name or caption shown in the title bar.
		 * @default ""
		 */
		title?: string;
	}

	const { code, title = "" }: Props = $props();

	const HIGHLIGHTED_CODE = $derived(highlightSvelteCode(code));
</script>

<div class="code-block">
	<div class="code-block-bar">
		<span class="code-block-title">{title}</span>
		<CopyButton label="Copy code" text={code} />
	</div>
	<!-- highlightSvelteCode escapes the code before wrapping its tokens, so the markup is safe to inject -->
	<!-- eslint-disable-next-line svelte/no-at-html-tags -->
	<pre class="code-block-content"><code>{@html HIGHLIGHTED_CODE}</code></pre>
</div>

<style>
	.code-block {
		overflow: hidden;
		border: 1px solid var(--color-border);
		border-radius: var(--radius-medium);
		background-color: var(--color-code-background);
	}

	.code-block-bar {
		display: flex;
		gap: 0.75rem;
		justify-content: space-between;
		align-items: center;
		padding: 0.5rem 0.75rem 0.5rem 1rem;
		border-bottom: 1px solid var(--color-border);
		background-color: var(--color-surface);
	}

	.code-block-title {
		overflow: hidden;
		color: var(--color-text-muted);
		font-family: var(--font-mono);
		font-size: 0.8125rem;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.code-block-content {
		overflow-x: auto;
		padding: 1rem 1.25rem;
		margin: 0;
		color: #e6edf3;
		font-family: var(--font-mono);
		font-size: 0.8125rem;
		line-height: 1.6;
		tab-size: 2;
	}

	.code-block-content :global(.token-attribute) {
		color: #d2a8ff;
	}

	.code-block-content :global(.token-comment) {
		color: #8b949e;
		font-style: italic;
	}

	.code-block-content :global(.token-keyword) {
		color: #ff7b72;
	}

	.code-block-content :global(.token-number) {
		color: #79c0ff;
	}

	.code-block-content :global(.token-string) {
		color: #a5d6ff;
	}

	.code-block-content :global(.token-tag) {
		color: #7ee787;
	}
</style>
