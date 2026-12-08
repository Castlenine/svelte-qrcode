import type {
	AnchorsColors,
	AnchorsInnerShape,
	AnchorsOuterShape,
	ErrorCorrectionLevel,
	Gradient,
	ModulesShape,
	Shape,
	TypeNumber,
} from "./types.js";
import type { DownloadFileFormat } from "./download.js";

/** Default value of every optional prop of the `QRCode` component, typed as the prop itself. */
interface QrCodeDefaultProps {
	anchorsColors: AnchorsColors | undefined;
	anchorsInnerColor: string | undefined;
	anchorsInnerShape: AnchorsInnerShape | undefined;
	anchorsOuterColor: string | undefined;
	anchorsOuterShape: AnchorsOuterShape | undefined;
	backgroundColor: string;
	backgroundGradient: Gradient | undefined;
	color: string;
	downloadUrlFileFormat: DownloadFileFormat;
	errorCorrectionLevel: ErrorCorrectionLevel | undefined;
	gradient: Gradient | undefined;
	hasBackgroundRoundedEdges: boolean;
	hasGappedModules: boolean;
	height: number | undefined;
	id: string | undefined;
	isResponsive: boolean;
	logoBackgroundColor: string;
	logoHeight: number | undefined;
	logoInBase64: string;
	logoPadding: number;
	logoPath: string;
	logoSize: number;
	logoWidth: number | undefined;
	modulesColor: string | undefined;
	modulesShape: ModulesShape | undefined;
	padding: number;
	shape: Shape;
	shouldGenerateDownloadUrl: boolean;
	shouldPrependUtf8Bom: boolean;
	shouldRemoveModulesBehindLogo: boolean;
	shouldWaitForLogo: boolean;
	size: number;
	title: string | undefined;
	typeNumber: TypeNumber;
	width: number | undefined;
}

/**
 * Default value of every optional `QRCode` prop, `undefined` ones included, so consumers can iterate its keys.
 * Frozen at runtime; typed by `QrCodeDefaultProps` instead of `as const` because the component initializes its props
 * from it, and literal types would narrow them (`size: 256` instead of `size: number`).
 */
const DEFAULT_QR_CODE_PROPS = Object.freeze<QrCodeDefaultProps>({
	anchorsColors: undefined,
	anchorsInnerColor: undefined,
	anchorsInnerShape: undefined,
	anchorsOuterColor: undefined,
	anchorsOuterShape: undefined,
	backgroundColor: "#ffffff",
	backgroundGradient: undefined,
	color: "#000000",
	downloadUrlFileFormat: "svg",
	errorCorrectionLevel: undefined,
	gradient: undefined,
	hasBackgroundRoundedEdges: false,
	hasGappedModules: false,
	height: undefined,
	id: undefined,
	isResponsive: false,
	logoBackgroundColor: "",
	logoHeight: undefined,
	logoInBase64: "",
	logoPadding: 1,
	logoPath: "",
	logoSize: 15,
	logoWidth: undefined,
	modulesColor: undefined,
	modulesShape: undefined,
	padding: 1,
	shape: "square",
	shouldGenerateDownloadUrl: false,
	shouldPrependUtf8Bom: false,
	shouldRemoveModulesBehindLogo: true,
	shouldWaitForLogo: false,
	size: 256,
	title: undefined,
	typeNumber: 0,
	width: undefined,
});

export type { QrCodeDefaultProps };

export { DEFAULT_QR_CODE_PROPS };
