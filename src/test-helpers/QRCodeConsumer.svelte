<!--
	@component
	Test-only parent of `QRCode`: listens to every event with `on:`, as a consumer's markup does (the listeners exist
	before `QRCode` mounts), and reports each one to `onEvent`.
-->
<script lang="ts">
	import type { ComponentProps } from "svelte";

	import QRCode from "$lib/qrcode/QRCode.svelte";

	/** Props passed through to `QRCode`. */
	export let qrCodeProps: ComponentProps<QRCode>;
	/** Receives the name and detail of every `QRCode` event. */
	export let onEvent: (name: string, detail: unknown) => void;
	/** Receives the `QRCode` instance once it exists, so a test can also subscribe with `$on`. */
	export let onQrCodeMount: ((qrCode: QRCode) => void) | undefined = undefined;

	let qrCode: QRCode | undefined;

	function handleQrCodeGenerated(event: CustomEvent<unknown>): void {
		onEvent("qrCodeGenerated", event.detail);
	}

	function handleQrCodeRegeneratedWithLogo(event: CustomEvent<unknown>): void {
		onEvent("qrCodeRegeneratedWithLogo", event.detail);
	}

	function handleQrCodeGenerationFailed(event: CustomEvent<unknown>): void {
		onEvent("qrCodeGenerationFailed", event.detail);
	}

	function handleDownloadUrlGenerated(event: CustomEvent<unknown>): void {
		onEvent("downloadUrlGenerated", event.detail);
	}

	function handleDownloadUrlGenerationFailed(event: CustomEvent<unknown>): void {
		onEvent("downloadUrlGenerationFailed", event.detail);
	}

	$: if (qrCode != null) onQrCodeMount?.(qrCode);
</script>

<QRCode
	bind:this={qrCode}
	{...qrCodeProps}
	on:qrCodeGenerated={handleQrCodeGenerated}
	on:qrCodeRegeneratedWithLogo={handleQrCodeRegeneratedWithLogo}
	on:qrCodeGenerationFailed={handleQrCodeGenerationFailed}
	on:downloadUrlGenerated={handleDownloadUrlGenerated}
	on:downloadUrlGenerationFailed={handleDownloadUrlGenerationFailed} />
