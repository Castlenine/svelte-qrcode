<!--
	@component
	Test-only parent of `QRCode`, written as consumer markup: it binds `downloadUrl` to its own state (mirrored in the
	`download-url` `<output>`, whose `data-is-undefined` tells `undefined` from `""`), reports every value `QRCode` writes
	through that binding, passes the `loading` and `failed` snippets, and can unmount the `QRCode` child alone through
	`isQrCodeShown` while its own state stays observable.
-->
<script lang="ts">
	import type { QrCodeProps } from "#lib/qrcode/types.js";

	import QRCode from "#lib/qrcode/QRCode.svelte";

	export interface Props {
		/** Props passed through to `QRCode`, except `downloadUrl` and the snippets the harness provides. */
		qrCodeProps: Omit<QrCodeProps, "downloadUrl" | "failed" | "loading">;
		/** Initial value of the parent state bound to `downloadUrl`; `undefined` when omitted. */
		initialDownloadUrl?: string | undefined;
		/** `false` unmounts the `QRCode` child; the parent and its bound state stay. */
		isQrCodeShown?: boolean;
		/** Called with each value `QRCode` writes to the bound `downloadUrl`, synchronously and in order. */
		onDownloadUrlWrite?: (downloadUrl: string | undefined) => void;
	}

	const { qrCodeProps, initialDownloadUrl, isQrCodeShown = true, onDownloadUrlWrite }: Props = $props();

	// svelte-ignore state_referenced_locally
	let downloadUrl = $state(initialDownloadUrl);

	function getDownloadUrl(): string | undefined {
		return downloadUrl;
	}

	function setDownloadUrl(value: string | undefined): void {
		downloadUrl = value;
		onDownloadUrlWrite?.(value);
	}
</script>

<output data-testid="download-url" data-is-undefined={downloadUrl == null}>{downloadUrl}</output>

{#if isQrCodeShown}
	<QRCode {...qrCodeProps} bind:downloadUrl={getDownloadUrl, setDownloadUrl}>
		{#snippet loading()}
			<p data-testid="loading">Loading the logo</p>
		{/snippet}
		{#snippet failed(message)}
			<p data-testid="failed">{message}</p>
		{/snippet}
	</QRCode>
{/if}
