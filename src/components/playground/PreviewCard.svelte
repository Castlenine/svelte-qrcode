<!--
@component
Live preview of the playground QR code: the rendered code, the encoding it resolved to, the latest error, the download
link, the share and reset actions, and a log of the component callbacks (newest first, local time).

&nbsp;

Usage:
```svelte
<PreviewCard {qrCodeProps} {shareUrl} onEnableDownload={handleEnableDownload} onOptionsReset={handleReset} />
```
-->

<script lang="ts">
	import type { DownloadFileFormat, DownloadUrlGeneratedDetail, QrCodeGeneratedDetail } from "#lib/index.js";
	import type { EventLogEntry, LoggedEvent } from "./event-log.js";
	import type { PlaygroundQrCodeProps } from "./options.js";

	import { DEFAULT_QR_CODE_PROPS, QRCode } from "#lib/index.js";
	import { getSymbolSize } from "#lib/qrcode/encoder/matrix.js";

	import CopyButton from "#shared/CopyButton.svelte";
	import { keyboardScrollable } from "#shared/keyboard-scrollable.js";

	import { prependEventLogEntry } from "./event-log.js";

	export interface Props {
		/** Props of the previewed QR code. **Required.** */
		qrCodeProps: PlaygroundQrCodeProps;
		/**
		 * Link restoring the current options; `""` until it is known (in the browser).
		 * @default ""
		 */
		shareUrl?: string;
		/** Called when the visitor asks to turn on `shouldGenerateDownloadUrl`. */
		onEnableDownload?: () => void;
		/** Called when the visitor asks to restore every default option. */
		onOptionsReset?: () => void;
	}

	const { qrCodeProps, shareUrl = "", onEnableDownload, onOptionsReset }: Props = $props();

	let downloadFileFormat = $state<DownloadFileFormat>(DEFAULT_QR_CODE_PROPS.downloadUrlFileFormat);
	let downloadUrl = $state<string>();
	let encoding = $state<QrCodeGeneratedDetail | undefined>(undefined);
	let errorMessage = $state("");
	let eventLog = $state.raw<readonly EventLogEntry[]>([]);

	const SYMBOL_SIZE = $derived(encoding ? getSymbolSize(encoding.version) : 0);
	const SYMBOL_DIMENSIONS = $derived(`${SYMBOL_SIZE}×${SYMBOL_SIZE}`);
	const EVENT_COUNT_LABEL = $derived(eventLog.length === 1 ? "1 entry" : `${eventLog.length} entries`);

	const QR_CODE_ID = "playground-qr-code";

	/**
	 * Adds a callback call at the top of the log, stamped with the current time.
	 * @param event - Callback name and its argument as text.
	 */
	function logEvent(event: LoggedEvent): void {
		eventLog = prependEventLogEntry(eventLog, event, new Date());
	}

	/**
	 * Formats the encoding passed to a generation callback.
	 * @param detail - Resolved encoding.
	 * @returns The encoding as text.
	 */
	function formatEncoding(detail: QrCodeGeneratedDetail): string {
		return `version ${detail.version}, level ${detail.errorCorrectionLevel}, ${detail.mode}`;
	}

	function handleQrCodeGenerated(detail: QrCodeGeneratedDetail): void {
		encoding = detail;
		errorMessage = "";
		logEvent({ detail: formatEncoding(detail), name: "onQrCodeGenerated" });
	}

	function handleQrCodeRegeneratedWithLogo(detail: QrCodeGeneratedDetail): void {
		encoding = detail;
		errorMessage = "";
		logEvent({ detail: formatEncoding(detail), name: "onQrCodeRegeneratedWithLogo" });
	}

	function handleQrCodeGenerationFailed(message: string): void {
		encoding = undefined;
		errorMessage = message;
		logEvent({ detail: message, name: "onQrCodeGenerationFailed" });
	}

	function handleDownloadUrlGenerated(detail: DownloadUrlGeneratedDetail): void {
		downloadFileFormat = detail.fileFormat;
		logEvent({ detail: `${detail.fileFormat} · ${detail.url}`, name: "onDownloadUrlGenerated" });
	}

	function handleDownloadUrlGenerationFailed(message: string): void {
		logEvent({ detail: message, name: "onDownloadUrlGenerationFailed" });
	}

	function handleClearEventLog(): void {
		eventLog = [];
	}

	function handleEnableDownload(): void {
		onEnableDownload?.();
	}

	function handleReset(): void {
		onOptionsReset?.();
	}
</script>

<section class="preview-card card" aria-labelledby="preview-title">
	<header class="preview-header">
		<h2 id="preview-title" class="preview-title">Preview</h2>
		{#if encoding}
			<ul class="chip-list" aria-label="Resolved encoding">
				<li class="chip">
					Symbol version <strong>{encoding.version}</strong> ·
					<strong>{SYMBOL_DIMENSIONS}</strong>
				</li>
				<li class="chip">Error correction <strong>{encoding.errorCorrectionLevel}</strong></li>
				<li class="chip">Mode <strong>{encoding.mode}</strong></li>
			</ul>
		{/if}
	</header>

	<div class="preview-stage">
		{#if errorMessage}
			<p class="preview-placeholder">Nothing to render</p>
		{/if}
		<div class="preview-frame" class:is-responsive={qrCodeProps.isResponsive}>
			<QRCode
				id={QR_CODE_ID}
				{...qrCodeProps}
				bind:downloadUrl
				onDownloadUrlGenerated={handleDownloadUrlGenerated}
				onDownloadUrlGenerationFailed={handleDownloadUrlGenerationFailed}
				onQrCodeGenerated={handleQrCodeGenerated}
				onQrCodeGenerationFailed={handleQrCodeGenerationFailed}
				onQrCodeRegeneratedWithLogo={handleQrCodeRegeneratedWithLogo} />
		</div>
	</div>

	{#if errorMessage}
		<p class="preview-error" role="alert">{errorMessage}</p>
	{/if}

	<div class="preview-actions">
		{#if !qrCodeProps.shouldGenerateDownloadUrl}
			<button class="button button-primary" type="button" onclick={handleEnableDownload}>Enable download</button>
		{:else if downloadUrl}
			<a class="button button-primary" href={downloadUrl} download="qr-code.{downloadFileFormat}" rel="external">
				Download {downloadFileFormat.toUpperCase()}
			</a>
		{:else}
			<button class="button" type="button" disabled>
				{errorMessage === "" ? "Preparing the download…" : "Download unavailable"}
			</button>
		{/if}
		<CopyButton label="Copy link" text={shareUrl} />
		<button class="button reset-button" type="button" onclick={handleReset}>Reset</button>
	</div>

	<div class="event-log">
		<div class="event-log-header">
			<h3 id="event-log-title" class="event-log-title">
				Events <span class="event-log-count">{EVENT_COUNT_LABEL}</span>
			</h3>
			<button class="clear-button" type="button" disabled={eventLog.length === 0} onclick={handleClearEventLog}>
				Clear
			</button>
		</div>
		{#if eventLog.length === 0}
			<p class="event-log-empty">No event yet.</p>
		{:else}
			<div class="event-log-scroll" role="region" {@attach keyboardScrollable} aria-labelledby="event-log-title">
				<ol class="event-log-list">
					{#each eventLog as entry (entry.id)}
						<li class="event-log-entry" class:is-failure={entry.name.endsWith("Failed")}>
							<span class="event-time">{entry.time}</span>
							<span class="event-name">{entry.name}</span>
							{#if entry.detail}
								<span class="event-detail">{entry.detail}</span>
							{/if}
						</li>
					{/each}
				</ol>
			</div>
		{/if}
	</div>
</section>

<style>
	.preview-card {
		display: flex;
		gap: 1rem;
		flex-direction: column;
		padding: 1.25rem;
	}

	.preview-header {
		display: flex;
		gap: 0.5rem;
		flex-direction: column;
		align-items: flex-start;
	}

	.preview-title {
		margin: 0;
		font-size: 1.125rem;
	}

	.chip-list {
		display: flex;
		gap: 0.375rem;
		flex-wrap: wrap;
		list-style: none;
		padding: 0;
		margin: 0;
	}

	.chip {
		padding: 0.125rem 0.625rem;
		border: 1px solid var(--color-border-strong);
		border-radius: var(--radius-pill);
		background-color: var(--color-surface-raised);
		color: var(--color-text-muted);
		font-size: 0.75rem;
	}

	.chip strong {
		color: var(--color-accent-text);
		font-family: var(--font-mono);
	}

	.preview-stage {
		position: relative;
		display: flex;
		overflow: auto;
		justify-content: center;
		align-items: center;
		min-height: 18rem;
		max-height: 70vh;
		padding: 1.5rem;
		border: 1px solid var(--color-border);
		border-radius: var(--radius-medium);
		background-color: var(--color-background);
		background-image: radial-gradient(circle at 1px 1px, var(--color-border) 1px, transparent 0);
		background-size: 1.25rem 1.25rem;
	}

	.preview-placeholder {
		margin: 0;
		color: var(--color-text-muted);
		font-size: 0.875rem;
	}

	.preview-frame {
		display: flex;
		justify-content: center;
		max-width: 100%;
	}

	.preview-frame.is-responsive {
		width: min(100%, 20rem);
		outline: 1px dashed var(--color-border-strong);
		outline-offset: 0.5rem;
	}

	.preview-frame :global(svg) {
		display: block;
		max-width: 100%;
		height: auto;
	}

	.preview-error {
		overflow-wrap: anywhere;
		padding: 0.75rem 1rem;
		border: 1px solid #ff8a8066;
		border-radius: var(--radius-medium);
		margin: 0;
		background-color: #ff8a801a;
		color: var(--color-danger);
		font-size: 0.875rem;
	}

	.preview-actions {
		display: flex;
		gap: 0.5rem;
		flex-wrap: wrap;
		align-items: center;
	}

	.preview-actions .button {
		min-height: 2.25rem;
		padding: 0.375rem 0.875rem;
		font-size: 0.875rem;
	}

	.reset-button {
		margin-left: auto;
	}

	.event-log {
		padding-top: 1rem;
		border-top: 1px solid var(--color-border);
	}

	.event-log-header {
		display: flex;
		justify-content: space-between;
		align-items: center;
		margin-bottom: 0.5rem;
	}

	.event-log-title {
		margin: 0;
		font-size: 0.875rem;
	}

	.event-log-count {
		color: var(--color-text-muted);
		font-size: 0.75rem;
		font-weight: 400;
	}

	.clear-button {
		padding: 0.125rem 0.5rem;
		border: 0;
		border-radius: var(--radius-small);
		background-color: transparent;
		color: var(--color-accent-text);
		font: inherit;
		font-size: 0.8125rem;
		cursor: pointer;
	}

	.clear-button:hover {
		background-color: var(--color-surface-raised);
	}

	.clear-button:disabled {
		color: var(--color-text-muted);
		cursor: not-allowed;
	}

	.event-log-empty {
		margin: 0;
		color: var(--color-text-muted);
		font-size: 0.8125rem;
	}

	.event-log-scroll {
		overflow-y: auto;
		overscroll-behavior: contain;

		/* 10 entries (two 0.75rem lines at line-height 1.6, plus 0.75rem of padding) and the 9 gaps between them */
		max-height: calc(10 * (2 * 0.75rem * 1.6 + 0.75rem) + 9 * 0.25rem);
		border-radius: var(--radius-small);
	}

	.event-log-list {
		display: flex;
		gap: 0.25rem;
		flex-direction: column;
		list-style: none;
		padding: 0;
		margin: 0;
		font-family: var(--font-mono);
		font-size: 0.75rem;
		line-height: 1.6;
	}

	.event-log-entry {
		display: grid;
		gap: 0 0.75rem;
		grid-template-columns: auto minmax(0, 1fr);
		padding: 0.375rem 0.5rem;
		border-radius: var(--radius-small);
		background-color: var(--color-surface-raised);
	}

	.event-time {
		color: var(--color-text-muted);
	}

	.event-name {
		color: var(--color-success);
	}

	.event-log-entry.is-failure .event-name {
		color: var(--color-danger);
	}

	.event-detail {
		overflow: hidden;
		grid-column: 2;
		color: var(--color-text-muted);
		text-overflow: ellipsis;
		white-space: nowrap;
	}
</style>
