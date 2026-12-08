import QRCode from "./qrcode/QRCode.svelte";

export type { QrCodeDefaultProps } from "./qrcode/defaults";

export type { DownloadFileFormat } from "./qrcode/download";

export type {
	AnchorColors,
	AnchorsColors,
	AnchorsInnerShape,
	AnchorsOuterShape,
	DownloadUrlGeneratedDetail,
	EncodingMode,
	ErrorCorrectionLevel,
	Gradient,
	GradientColorStop,
	ModulesShape,
	QrCodeGeneratedDetail,
	Shape,
	TypeNumber,
} from "./qrcode/types";

export default QRCode;

export { DEFAULT_QR_CODE_PROPS } from "./qrcode/defaults";

export { DOWNLOAD_FILE_FORMATS } from "./qrcode/download";

export { ANCHORS_INNER_SHAPES, ANCHORS_OUTER_SHAPES, MODULES_SHAPES, SHAPES } from "./qrcode/types";

export { QRCode };
