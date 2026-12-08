<!--
@component
Gallery: every shape shortcut, module shape, eye frame shape and eye ball shape, each rendered as a scannable code,
followed by the feature samples (data kinds, sizes, padding, colors and gradients, forwarded attributes, error
correction levels, logos with a loading snippet, and bound download URLs), each rendered by the component with fixed
props. An index at the top links to every section.
-->

<script lang="ts">
	import type { AnchorsColors, DownloadFileFormat, Gradient } from "#lib/index.js";

	import {
		ANCHORS_INNER_SHAPES,
		ANCHORS_OUTER_SHAPES,
		DOWNLOAD_FILE_FORMATS,
		MODULES_SHAPES,
		QRCode,
		SHAPES,
	} from "#lib/index.js";

	import {
		LIGHTNING_LOGO_IN_BASE64,
		LIGHTNING_LOGO_PATH,
		PACKAGE_NAME,
		SAMPLE_DATA,
		TOTP_DATA,
	} from "#shared/sample-values.js";
	import PageHeader from "#shared/PageHeader.svelte";
	import SampleCard from "#shared/SampleCard.svelte";

	interface DownloadSample {
		fileFormat: DownloadFileFormat;
		id: string;
		isResponsive: boolean;
		label: string;
	}

	/** Download URL bound to each download sample by sample ID, `undefined` until the component generates it. */
	const SAMPLE_DOWNLOAD_URLS = $state<Record<string, string | undefined>>({});

	const BITCOIN_ADDRESS = "bitcoin:bc1qmhcxtwkcmkqlpajmd09ygzxwwujql74vdpzwd5";
	const DESCRIPTION = `Every shape of ${PACKAGE_NAME} as a scannable QR code (${SHAPES.length} shortcuts, ${MODULES_SHAPES.length} module shapes, ${ANCHORS_OUTER_SHAPES.length} eye frames and ${ANCHORS_INNER_SHAPES.length} eye balls), plus samples of data kinds, sizes, padding, colors, gradients, error correction levels, logos and downloads.`;
	const DOWNLOAD_SAMPLES: readonly DownloadSample[] = [
		...DOWNLOAD_FILE_FORMATS.map((fileFormat) => ({
			fileFormat,
			id: fileFormat,
			isResponsive: false,
			label: `${fileFormat} format`,
		})),
		{ fileFormat: "svg", id: "responsive-svg", isResponsive: true, label: "svg format with isResponsive" },
		{ fileFormat: "png", id: "responsive-png", isResponsive: true, label: "png format with isResponsive" },
	] as const;
	const LONG_DATA =
		"Bitcoin. A purely P2P version of electronic cash would allow online payments to be sent directly from one party to another without going through a financial institution. Digital signatures provide part of the solution, but the main benefits are lost if a trusted third party is still required to prevent double-spending. We propose a solution to the double-spending problem using a peer-to-peer network. The network timestamps transactions by hashing them into an ongoing chain of hash-based proof-of-work, forming a record that cannot be changed without redoing the proof-of-work. The longest chain not only serves as proof of the sequence of events witnessed, but proof that it came from the largest pool of CPU power. As long as a majority of CPU power is controlled by nodes that are not cooperating to attack the network, they'll generate the longest chain and outpace attackers. The network itself requires minimal structure. Messages are broadcast on a best effort basis, and nodes can leave and rejoin the network at will, accepting the longest proof-of-work chain as proof of what happened while they were gone. 1. Introduction Commerce on the Internet has come to rely almost exclusively on financial institutions serving as trusted third parties to process electronic payments. While the system works well enough for most transactions, it still suffers from the inherent weaknesses of the trust based model. Completely non-reversible transactions are not really possible, since financial institutions cannot avoid mediating disputes. The cost of mediation increases transaction costs, limiting the minimum practical transaction size and cutting off the possibility for small casual transactions, and there is a broader cost in the loss of ability to make non-reversible payments for non-reversible services. With the possibility of reversal, the need for trust spreads. Merchants must be wary of their customers, hassling them for more information than they would otherwise need. A certain percentage of fraud is accepted as unavoidable. These costs and payment uncertainties can be avoided in person by using physical currency, but no mechanism exists to make payments over a communications channel without a trusted party. What is needed is an electronic payment system based on cryptographic proof instead of trust.";
	const PADDING = 2;
	const RADIAL_GRADIENT: Gradient = {
		colorStops: [
			{ color: "#000000", offsetInPercent: 0 },
			{ color: "#be123c", offsetInPercent: 100 },
		],
		type: "radial",
	} as const;
	const SECTIONS = [
		{ id: "shape", label: "Shape shortcut" },
		{ id: "modules-shape", label: "Module shapes" },
		{ id: "anchors-outer-shape", label: "Eye frames" },
		{ id: "anchors-inner-shape", label: "Eye balls" },
		{ id: "showcase", label: "Showcase" },
		{ id: "standard", label: "Standard QR codes" },
		{ id: "bitcoin", label: "Bitcoin addresses" },
		{ id: "sizes", label: "Sizes" },
		{ id: "padding", label: "Padding" },
		{ id: "colors", label: "Colors and gradients" },
		{ id: "error-correction", label: "Error correction" },
		{ id: "logos", label: "Logos" },
		{ id: "downloads", label: "Download URLs" },
		{ id: "totp", label: "One-time password" },
	] as const;
	const SHOWCASE_ANCHORS_COLORS: AnchorsColors = {
		bottomLeft: { inner: "#f59e0b", outer: "#0f766e" },
		topLeft: { inner: "#dc2626", outer: "#1d4ed8" },
		topRight: { inner: "#16a34a", outer: "#7c3aed" },
	} as const;
	const SHOWCASE_BACKGROUND_GRADIENT: Gradient = {
		colorStops: [
			{ color: "#ffffff", offsetInPercent: 0 },
			{ color: "#e0f2fe", offsetInPercent: 100 },
		],
		type: "radial",
	} as const;
	const SHOWCASE_GRADIENT: Gradient = {
		colorStops: [
			{ color: "#1d4ed8", offsetInPercent: 0 },
			{ color: "#9333ea", offsetInPercent: 100 },
		],
		rotationInDegrees: 45,
		type: "linear",
	} as const;
	const SIZE = 200;
	const TITLE = `Gallery · ${PACKAGE_NAME}`;
	const TOTAL_SHAPE_COUNT = MODULES_SHAPES.length + ANCHORS_OUTER_SHAPES.length + ANCHORS_INNER_SHAPES.length;
</script>

<svelte:head>
	<title>{TITLE}</title>
	<meta name="description" content={DESCRIPTION} />
	<meta content={TITLE} property="og:title" />
	<meta content={DESCRIPTION} property="og:description" />
</svelte:head>

<PageHeader title="{TOTAL_SHAPE_COUNT} shapes and every feature, rendered live" eyebrow="Gallery">
	Every shape code encodes <code>{SAMPLE_DATA}</code>: point your phone camera at each one, they should all open the
	same link. The feature samples that follow render fixed prop combinations; codes marked “may not scan” are expected
	edge cases. Combine any option in the playground.
</PageHeader>

<nav class="section-index" aria-label="Gallery sections">
	<ul class="section-index-list">
		{#each SECTIONS as section (section.id)}
			<li><a class="section-index-link" href="#{section.id}">{section.label}</a></li>
		{/each}
	</ul>
</nav>

<section id="shape" class="page-section" aria-labelledby="shape-title">
	<h2 id="shape-title">Shape shortcut <code class="prop-name">shape</code></h2>
	<p class="section-intro">
		Applies one shape to the modules and both eye layers, unless a layer has a shape of its own.
	</p>
	<div class="card-grid">
		{#each SHAPES as shape (shape)}
			<SampleCard caption={`shape="${shape}"`}>
				<QRCode title="QR code drawn with the {shape} shape" data={SAMPLE_DATA} padding={PADDING} {shape} size={SIZE} />
			</SampleCard>
		{/each}
	</div>
</section>

<section id="modules-shape" class="page-section" aria-labelledby="modules-shape-title">
	<h2 id="modules-shape-title">Module shapes <code class="prop-name">modulesShape</code></h2>
	<p class="section-intro">{MODULES_SHAPES.length} shapes for the data modules.</p>
	<div class="card-grid">
		{#each MODULES_SHAPES as modulesShape (modulesShape)}
			<SampleCard caption={`modulesShape="${modulesShape}"`}>
				<QRCode
					title="QR code with {modulesShape} modules"
					data={SAMPLE_DATA}
					{modulesShape}
					padding={PADDING}
					size={SIZE} />
			</SampleCard>
		{/each}
	</div>
</section>

<section id="anchors-outer-shape" class="page-section" aria-labelledby="anchors-outer-shape-title">
	<h2 id="anchors-outer-shape-title">Eye frames <code class="prop-name">anchorsOuterShape</code></h2>
	<p class="section-intro">{ANCHORS_OUTER_SHAPES.length} shapes for the outer 7×7 frame of the three eyes.</p>
	<div class="card-grid">
		{#each ANCHORS_OUTER_SHAPES as anchorsOuterShape (anchorsOuterShape)}
			<SampleCard caption={`anchorsOuterShape="${anchorsOuterShape}"`}>
				<QRCode
					title="QR code with {anchorsOuterShape} eye frames"
					{anchorsOuterShape}
					data={SAMPLE_DATA}
					padding={PADDING}
					size={SIZE} />
			</SampleCard>
		{/each}
	</div>
</section>

<section id="anchors-inner-shape" class="page-section" aria-labelledby="anchors-inner-shape-title">
	<h2 id="anchors-inner-shape-title">Eye balls <code class="prop-name">anchorsInnerShape</code></h2>
	<p class="section-intro">{ANCHORS_INNER_SHAPES.length} shapes for the inner 3×3 core of the three eyes.</p>
	<div class="card-grid">
		{#each ANCHORS_INNER_SHAPES as anchorsInnerShape (anchorsInnerShape)}
			<SampleCard caption={`anchorsInnerShape="${anchorsInnerShape}"`}>
				<QRCode
					title="QR code with {anchorsInnerShape} eye balls"
					{anchorsInnerShape}
					data={SAMPLE_DATA}
					padding={PADDING}
					size={SIZE} />
			</SampleCard>
		{/each}
	</div>
</section>

<section id="showcase" class="page-section" aria-labelledby="showcase-title">
	<h2 id="showcase-title">Showcase</h2>
	<div class="card-grid">
		<SampleCard caption="gradient + per-eye colors + logo">
			<QRCode
				id="sample-showcase"
				anchorsColors={SHOWCASE_ANCHORS_COLORS}
				backgroundGradient={SHOWCASE_BACKGROUND_GRADIENT}
				data={SAMPLE_DATA}
				gradient={SHOWCASE_GRADIENT}
				logoPath={LIGHTNING_LOGO_PATH}
				shape="rounded"
				hasBackgroundRoundedEdges />
		</SampleCard>
		<SampleCard caption="Rounded look (GitHub #6)">
			<QRCode
				anchorsInnerShape="rounded"
				anchorsOuterShape="extra-rounded"
				data={SAMPLE_DATA}
				modulesShape="rounded"
				shape="rounded" />
		</SampleCard>
		<SampleCard caption="circle look (connected-circle modules)">
			<QRCode data={SAMPLE_DATA} modulesShape="connected-circle" shape="circle" />
		</SampleCard>
		<SampleCard caption="circle look (shape=&quot;circle&quot;)">
			<QRCode color="#0f172a" data={SAMPLE_DATA} shape="circle" />
		</SampleCard>
		<SampleCard
			caption="class=&quot;framed-qr-code&quot; data-testid=&quot;framed-qr-code&quot; (forwarded to the <svg>)">
			<QRCode data-testid="framed-qr-code" class="framed-qr-code" data={SAMPLE_DATA} />
		</SampleCard>
	</div>
</section>

<section id="standard" class="page-section" aria-labelledby="standard-title">
	<h2 id="standard-title">Standard QR codes</h2>
	<div class="card-grid">
		<SampleCard caption="Hello world!"><QRCode data="Hello world!" /></SampleCard>
		<SampleCard caption="This is a test"><QRCode data="This is a test" /></SampleCard>
		<SampleCard caption={SAMPLE_DATA}><QRCode data={SAMPLE_DATA} /></SampleCard>
		<SampleCard caption="https://castlenine.io?lang=fr"><QRCode data="https://castlenine.io?lang=fr" /></SampleCard>
	</div>

	<h3 class="subsection-title">Long data</h3>
	<div class="card-grid">
		<SampleCard caption="{LONG_DATA.length} characters"><QRCode data={LONG_DATA} /></SampleCard>
	</div>

	<h3 class="subsection-title">Numeric and alphanumeric modes</h3>
	<div class="card-grid">
		<SampleCard caption="numeric: 0123456789012345"><QRCode data="0123456789012345" /></SampleCard>
		<SampleCard caption="alphanumeric: HELLO WORLD 123"><QRCode data="HELLO WORLD 123" /></SampleCard>
	</div>

	<h3 class="subsection-title">Non-ASCII data <code>shouldPrependUtf8Bom</code></h3>
	<div class="card-grid">
		<SampleCard caption="without byte order mark"><QRCode data="Café ☕ 日本語" /></SampleCard>
		<SampleCard caption="with byte order mark"><QRCode data="Café ☕ 日本語" shouldPrependUtf8Bom /></SampleCard>
	</div>
</section>

<section id="bitcoin" class="page-section" aria-labelledby="bitcoin-title">
	<h2 id="bitcoin-title">Bitcoin addresses</h2>
	<p class="section-intro">Not mine, just random addresses for testing purposes.</p>
	<div class="card-grid">
		<SampleCard caption="genesis block address">
			<QRCode
				data="bitcoin:04678afdb0fe5548271967f1a67130b7105cd6a828e03909a67962e0ea1f61deb649f6bc3f4cef38c4f35504e51ec112de5c384df7ba0b8d578a4c702b6bf11d5f" />
		</SampleCard>
		<SampleCard caption="4th halving address">
			<QRCode data="bitcoin:18cBEMRxXHqzWWCxZNtU91F5sbUNKhL5PX" />
		</SampleCard>
		<SampleCard caption="bech32 address"><QRCode data={BITCOIN_ADDRESS} /></SampleCard>
		<SampleCard caption="typeNumber 4"><QRCode data={BITCOIN_ADDRESS} typeNumber={4} /></SampleCard>
		<SampleCard caption="errorCorrectionLevel=&quot;H&quot;">
			<QRCode data={BITCOIN_ADDRESS} errorCorrectionLevel="H" />
		</SampleCard>
		<SampleCard
			caption="errorCorrectionLevel=&quot;H&quot;, typeNumber 4"
			note="Fails by design: the data needs version 6 at level H.">
			<QRCode data={BITCOIN_ADDRESS} errorCorrectionLevel="H" typeNumber={4}>
				{#snippet failed(message)}
					<span class="sample-failure">{message}</span>
				{/snippet}
			</QRCode>
		</SampleCard>
	</div>
</section>

<section id="sizes" class="page-section" aria-labelledby="size-title">
	<h2 id="size-title">Sizes</h2>
	<div class="card-grid">
		<SampleCard caption="size 50"><QRCode data={SAMPLE_DATA} size={50} /></SampleCard>
		<SampleCard caption="size 100"><QRCode data={SAMPLE_DATA} size={100} /></SampleCard>
		<SampleCard caption="size 150"><QRCode data={SAMPLE_DATA} size={150} /></SampleCard>
		<SampleCard caption="size 200"><QRCode data={SAMPLE_DATA} size={200} /></SampleCard>
	</div>

	<h3 class="subsection-title">Width different from height</h3>
	<div class="card-grid">
		<SampleCard caption="width 100" note="May not scan: the code is stretched.">
			<QRCode width={100} data={SAMPLE_DATA} />
		</SampleCard>
		<SampleCard caption="width 100, height 150"><QRCode width={100} height={150} data={SAMPLE_DATA} /></SampleCard>
		<SampleCard caption="width 150, height 150"><QRCode width={150} height={150} data={SAMPLE_DATA} /></SampleCard>
	</div>

	<h3 class="subsection-title">Responsive (30% width container)</h3>
	<SampleCard caption="isResponsive" isWide>
		<div class="responsive-box">
			<QRCode data={SAMPLE_DATA} isResponsive />
		</div>
	</SampleCard>
</section>

<section id="padding" class="page-section" aria-labelledby="padding-title">
	<h2 id="padding-title">Padding 0 to 20</h2>
	<div class="card-grid">
		<SampleCard caption="padding 0" note="May not scan on a dark page background.">
			<QRCode data={SAMPLE_DATA} padding={0} />
		</SampleCard>
		<SampleCard caption="padding 5"><QRCode data={SAMPLE_DATA} padding={5} /></SampleCard>
		<SampleCard caption="padding 10"><QRCode data={SAMPLE_DATA} padding={10} /></SampleCard>
		<SampleCard caption="padding 20"><QRCode data={SAMPLE_DATA} padding={20} /></SampleCard>
	</div>
</section>

<section id="colors" class="page-section" aria-labelledby="colors-title">
	<h2 id="colors-title">Colors and gradients</h2>
	<div class="card-grid">
		<SampleCard caption="color=&quot;#900&quot;"><QRCode color="#900" data={SAMPLE_DATA} /></SampleCard>
		<SampleCard caption="color=&quot;#090&quot;"><QRCode color="#090" data={SAMPLE_DATA} /></SampleCard>
		<SampleCard caption="white on green">
			<QRCode backgroundColor="#090" color="#fff" data={SAMPLE_DATA} />
		</SampleCard>
		<SampleCard caption="inverted (white on black)" note="May not scan with every scanner.">
			<QRCode backgroundColor="#000" color="#fff" data={SAMPLE_DATA} />
		</SampleCard>
		<SampleCard caption="anchorsOuterColor + anchorsInnerColor">
			<QRCode anchorsInnerColor="blue" anchorsOuterColor="#0f0" data={SAMPLE_DATA} />
		</SampleCard>
		<SampleCard caption="modulesColor + anchorsInnerColor on yellow">
			<QRCode anchorsInnerColor="green" backgroundColor="yellow" data={SAMPLE_DATA} modulesColor="red" />
		</SampleCard>
		<SampleCard caption="same, circle with rounded edges">
			<QRCode
				anchorsInnerColor="green"
				backgroundColor="yellow"
				data={SAMPLE_DATA}
				modulesColor="red"
				shape="circle"
				hasBackgroundRoundedEdges />
		</SampleCard>
		<SampleCard caption="anchorsColors (per eye)">
			<QRCode anchorsColors={SHOWCASE_ANCHORS_COLORS} data={SAMPLE_DATA} />
		</SampleCard>
		<SampleCard caption="linear gradient">
			<QRCode id="sample-linear-gradient" data={SAMPLE_DATA} gradient={SHOWCASE_GRADIENT} />
		</SampleCard>
		<SampleCard caption="radial gradient + backgroundGradient">
			<QRCode
				id="sample-radial-gradient"
				backgroundGradient={SHOWCASE_BACKGROUND_GRADIENT}
				data={SAMPLE_DATA}
				gradient={RADIAL_GRADIENT} />
		</SampleCard>
	</div>

	<h3 class="subsection-title">Rounded background edges and gapped modules</h3>
	<div class="card-grid">
		<SampleCard caption="square, hasBackgroundRoundedEdges">
			<QRCode backgroundColor="#00f" color="#fff" data={SAMPLE_DATA} hasBackgroundRoundedEdges />
		</SampleCard>
		<SampleCard caption="circle, hasBackgroundRoundedEdges">
			<QRCode backgroundColor="#000" color="#fff" data={SAMPLE_DATA} shape="circle" hasBackgroundRoundedEdges />
		</SampleCard>
		<SampleCard caption="square, hasGappedModules"><QRCode data={SAMPLE_DATA} hasGappedModules /></SampleCard>
		<SampleCard caption="circle, hasGappedModules">
			<QRCode data={SAMPLE_DATA} shape="circle" hasGappedModules />
		</SampleCard>
	</div>
</section>

<section id="error-correction" class="page-section" aria-labelledby="error-correction-title">
	<h2 id="error-correction-title">Error correction L, M, Q and H</h2>
	<div class="card-grid">
		<SampleCard caption="errorCorrectionLevel=&quot;L&quot;">
			<QRCode data={SAMPLE_DATA} errorCorrectionLevel="L" />
		</SampleCard>
		<SampleCard caption="errorCorrectionLevel=&quot;M&quot;">
			<QRCode data={SAMPLE_DATA} errorCorrectionLevel="M" />
		</SampleCard>
		<SampleCard caption="errorCorrectionLevel=&quot;Q&quot;">
			<QRCode data={SAMPLE_DATA} errorCorrectionLevel="Q" />
		</SampleCard>
		<SampleCard caption="errorCorrectionLevel=&quot;H&quot;">
			<QRCode data={SAMPLE_DATA} errorCorrectionLevel="H" />
		</SampleCard>
	</div>
</section>

<section id="logos" class="page-section" aria-labelledby="logo-title">
	<h2 id="logo-title">Logos</h2>
	<p class="section-intro">Without <code>errorCorrectionLevel</code>, a logo switches the code to level H.</p>
	<div class="card-grid">
		<SampleCard caption="logoPath"><QRCode data={SAMPLE_DATA} logoPath={LIGHTNING_LOGO_PATH} /></SampleCard>
		<SampleCard caption="logoPath without the first slash">
			<QRCode data={SAMPLE_DATA} logoBackgroundColor="#090" logoPath="logo/lightning.svg" />
		</SampleCard>
		<SampleCard caption="logoPadding 0 (1 logoPadding = 1 module)">
			<QRCode data={SAMPLE_DATA} logoBackgroundColor="#090" logoPadding={0} logoPath={LIGHTNING_LOGO_PATH} />
		</SampleCard>
		<SampleCard caption="logoPadding 2">
			<QRCode data={SAMPLE_DATA} logoBackgroundColor="#090" logoPadding={2} logoPath={LIGHTNING_LOGO_PATH} />
		</SampleCard>
		<SampleCard caption="decimal logoSize 22.1">
			<QRCode data={SAMPLE_DATA} logoBackgroundColor="#090" logoPath={LIGHTNING_LOGO_PATH} logoSize={22.1} />
		</SampleCard>
		<SampleCard
			caption="logoWidth 20, logoHeight 30"
			note="May not scan: the logo covers more than 15% of the modules.">
			<QRCode
				data={SAMPLE_DATA}
				logoBackgroundColor="#090"
				logoHeight={30}
				logoPath={LIGHTNING_LOGO_PATH}
				logoWidth={20} />
		</SampleCard>
		<SampleCard
			caption="logoWidth 20, logoHeight 30, width 256, height 200"
			note="May not scan: the logo covers more than 15% of the modules.">
			<QRCode
				width={256}
				height={200}
				data={SAMPLE_DATA}
				logoBackgroundColor="#090"
				logoHeight={30}
				logoPath={LIGHTNING_LOGO_PATH}
				logoWidth={20} />
		</SampleCard>
		<SampleCard caption="transparent logoBackgroundColor">
			<QRCode data={SAMPLE_DATA} logoBackgroundColor="transparent" logoPath={LIGHTNING_LOGO_PATH} logoSize={20} />
		</SampleCard>
		<SampleCard
			caption="shouldRemoveModulesBehindLogo false"
			note="May not scan: the modules stay under the logo, which covers more than 15% of them.">
			<QRCode data={SAMPLE_DATA} logoPath={LIGHTNING_LOGO_PATH} logoSize={25} shouldRemoveModulesBehindLogo={false} />
		</SampleCard>
		<SampleCard caption="png"><QRCode data={SAMPLE_DATA} logoPath="/logo/lightning.png" /></SampleCard>
		<SampleCard caption="jpeg"><QRCode data={SAMPLE_DATA} logoPath="/logo/lightning.jpeg" /></SampleCard>
		<SampleCard caption="webp"><QRCode data={SAMPLE_DATA} logoPath="/logo/lightning.webp" /></SampleCard>
		<SampleCard caption="gif"><QRCode data={SAMPLE_DATA} logoPath="/logo/lightning.gif" /></SampleCard>
		<SampleCard caption="shouldWaitForLogo">
			<div class="logo-wait-box">
				<!-- The square box keeps the card from resizing when the logo is loaded -->
				<QRCode data={SAMPLE_DATA} logoPath="/logo/lightning.gif" shouldWaitForLogo />
			</div>
		</SampleCard>
		<SampleCard caption={"shouldWaitForLogo + {#snippet loading()}"}>
			<div class="logo-wait-box">
				<QRCode data={SAMPLE_DATA} logoPath="/logo/lightning.gif" shouldWaitForLogo>
					{#snippet loading()}
						<span class="logo-loading">Loading the logo…</span>
					{/snippet}
				</QRCode>
			</div>
		</SampleCard>
		<SampleCard caption="logoInBase64">
			<QRCode data={SAMPLE_DATA} logoBackgroundColor="#ef0" logoInBase64={LIGHTNING_LOGO_IN_BASE64} />
		</SampleCard>
		<SampleCard caption="logoInBase64 with shouldWaitForLogo (should be ignored)">
			<QRCode data={SAMPLE_DATA} logoBackgroundColor="#ef0" logoInBase64={LIGHTNING_LOGO_IN_BASE64} shouldWaitForLogo />
		</SampleCard>
		<SampleCard caption="external URL">
			<QRCode
				data={SAMPLE_DATA}
				logoBackgroundColor="#090"
				logoPath="https://upload.wikimedia.org/wikipedia/commons/a/a8/Lightning_bolt_simple.png" />
		</SampleCard>
		<SampleCard caption="incorrect path (no logo)" note="Logs a 404 and a warning in the console by design.">
			<QRCode data={SAMPLE_DATA} logoPath="/logo/lightning/image.png" />
		</SampleCard>
	</div>
</section>

<section id="downloads" class="page-section" aria-labelledby="download-title">
	<h2 id="download-title">Download URLs</h2>
	<p class="section-intro">
		Each code binds its download URL with <code>bind:downloadUrl</code>; the link appears once it is ready.
	</p>
	<div class="card-grid">
		{#each DOWNLOAD_SAMPLES as sample (sample.id)}
			<SampleCard isWide={sample.isResponsive}>
				<div class:responsive-download-box={sample.isResponsive}>
					<QRCode
						bind:downloadUrl={SAMPLE_DOWNLOAD_URLS[sample.id]}
						data={SAMPLE_DATA}
						downloadUrlFileFormat={sample.fileFormat}
						logoPath={LIGHTNING_LOGO_PATH}
						isResponsive={sample.isResponsive}
						shouldGenerateDownloadUrl />
				</div>
				{#snippet caption()}
					{#if SAMPLE_DOWNLOAD_URLS[sample.id]}
						<a
							class="download-link"
							href={SAMPLE_DOWNLOAD_URLS[sample.id]}
							download="qr-code-{sample.id}.{sample.fileFormat}"
							rel="external">
							Download ({sample.label})
						</a>
					{:else}
						<code>{sample.label}</code>
					{/if}
				{/snippet}
			</SampleCard>
		{/each}
		<SampleCard>
			<QRCode
				bind:downloadUrl={SAMPLE_DOWNLOAD_URLS["custom-color"]}
				anchorsInnerColor="orange"
				anchorsOuterColor="green"
				backgroundColor="yellow"
				data={SAMPLE_DATA}
				logoBackgroundColor="blue"
				logoPath={LIGHTNING_LOGO_PATH}
				modulesColor="red"
				hasGappedModules
				shouldGenerateDownloadUrl />
			{#snippet caption()}
				{#if SAMPLE_DOWNLOAD_URLS["custom-color"]}
					<a
						class="download-link"
						href={SAMPLE_DOWNLOAD_URLS["custom-color"]}
						download="qr-code-custom-color.svg"
						rel="external">
						Download (custom colors)
					</a>
				{:else}
					<code>custom colors</code>
				{/if}
			{/snippet}
		</SampleCard>
		<SampleCard>
			<QRCode
				id="sample-download-gradient"
				bind:downloadUrl={SAMPLE_DOWNLOAD_URLS["base64-gradient"]}
				data={SAMPLE_DATA}
				gradient={SHOWCASE_GRADIENT}
				logoBackgroundColor="#ef0"
				logoInBase64={LIGHTNING_LOGO_IN_BASE64}
				shouldGenerateDownloadUrl />
			{#snippet caption()}
				{#if SAMPLE_DOWNLOAD_URLS["base64-gradient"]}
					<a
						class="download-link"
						href={SAMPLE_DOWNLOAD_URLS["base64-gradient"]}
						download="qr-code-base64-gradient.svg"
						rel="external">
						Download (logoInBase64 + gradient)
					</a>
				{:else}
					<code>logoInBase64 + gradient</code>
				{/if}
			{/snippet}
		</SampleCard>
	</div>
</section>

<section id="totp" class="page-section" aria-labelledby="totp-title">
	<h2 id="totp-title">Time-based one-time password configuration</h2>
	<div class="card-grid">
		<SampleCard caption="otpauth://totp/ACME Co:john.doe@email.com"><QRCode data={TOTP_DATA} /></SampleCard>
	</div>
</section>

<style>
	.section-index {
		margin-bottom: 3rem;
	}

	.section-index-list {
		display: flex;
		gap: 0.5rem;
		flex-wrap: wrap;
		list-style: none;
		padding: 0;
		margin: 0;
	}

	.section-index-link {
		display: inline-block;
		padding: 0.25rem 0.75rem;
		border: 1px solid var(--color-border-strong);
		border-radius: var(--radius-pill);
		background-color: var(--color-surface);
		font-size: 0.875rem;
		font-weight: 600;
		text-decoration: none;
	}

	.section-index-link:hover {
		border-color: var(--color-accent-text);
		background-color: var(--color-surface-hover);
	}

	.page-section {
		scroll-margin-top: 5rem;
	}

	.prop-name {
		vertical-align: middle;
		padding: 0.125rem 0.5rem;
		border-radius: var(--radius-small);
		margin-left: 0.25rem;
		background-color: var(--color-surface-raised);
		color: var(--color-accent-text);
		font-size: 0.8em;
		font-weight: 500;
	}

	.subsection-title {
		margin: 2rem 0 1rem;
		color: var(--color-text);
	}

	.responsive-box {
		width: 30%;
	}

	.responsive-download-box {
		width: 80%;
		margin: 0 auto;
	}

	.logo-wait-box {
		width: 100%;
		max-width: 256px;
		aspect-ratio: 1 / 1;
	}

	.logo-loading {
		display: grid;
		height: 100%;
		color: var(--color-text-muted);
		font-size: 0.875rem;
		place-items: center;
	}

	.sample-failure {
		display: grid;
		height: 100%;
		color: var(--color-danger);
		font-size: 0.875rem;
		place-items: center;
	}

	/* The class is forwarded to the QRCode <svg>, outside this page's scope */
	:global(.framed-qr-code) {
		border-radius: 1.5rem;
		box-shadow:
			0 0 0 4px var(--color-accent),
			0 16px 32px -16px #03a903b3;
	}

	.download-link {
		font-weight: 600;
	}
</style>
