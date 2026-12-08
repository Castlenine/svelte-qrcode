import QRCode from "./qrcode/QRCode.svelte";

export type { QrCodeDefaultProps } from "./qrcode/defaults.js";

export type { DownloadFileFormat } from "./qrcode/download.js";

export type {
	AnchorColors,
	AnchorsColors,
	AnchorsInnerShape,
	AnchorsOuterShape,
	DownloadUrlGeneratedCallback,
	DownloadUrlGeneratedDetail,
	DownloadUrlGenerationFailedCallback,
	EncodingMode,
	ErrorCorrectionLevel,
	Gradient,
	GradientColorStop,
	ModulesShape,
	QrCodeGeneratedCallback,
	QrCodeGeneratedDetail,
	QrCodeGenerationFailedCallback,
	QrCodeProps,
	Shape,
	TypeNumber,
} from "./qrcode/types.js";

export default QRCode;

export { DEFAULT_QR_CODE_PROPS } from "./qrcode/defaults.js";

export { DOWNLOAD_FILE_FORMATS } from "./qrcode/download.js";

export { ANCHORS_INNER_SHAPES, ANCHORS_OUTER_SHAPES, MODULES_SHAPES, SHAPES } from "./qrcode/types.js";

export { QRCode };
