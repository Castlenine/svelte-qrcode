import type { Gradient, Shape } from "#lib/index.js";

/** Props of the brand QR code, shared by the playground hero and the generated favicon. */
interface BrandQrCodeProps {
	data: string;
	gradient: Gradient;
	hasBackgroundRoundedEdges: boolean;
	padding: number;
	shape: Shape;
}

const BRAND_QR_CODE_PROPS: Readonly<BrandQrCodeProps> = {
	data: "https://castlenine.io",
	gradient: {
		colorStops: [
			{ color: "#03a903", offsetInPercent: 0 },
			{ color: "#037003", offsetInPercent: 100 },
		],
		rotationInDegrees: 45,
		type: "linear",
	},
	hasBackgroundRoundedEdges: true,
	padding: 2,
	shape: "square",
} as const;

export type { BrandQrCodeProps };

export { BRAND_QR_CODE_PROPS };
