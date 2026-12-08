import { describe, expect, it } from "vitest";

import QRCodeDefault, {
	ANCHORS_INNER_SHAPES,
	ANCHORS_OUTER_SHAPES,
	DEFAULT_QR_CODE_PROPS,
	DOWNLOAD_FILE_FORMATS,
	MODULES_SHAPES,
	QRCode,
	SHAPES,
} from "./index.js";

// ─── Fixtures ───────────────────────────────────────────────────────────────────

// Every optional prop of the component with its documented default
const EXPECTED_DEFAULTS = {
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
} as const;

// ─── Tests ──────────────────────────────────────────────────────────────────────

describe("package entry", () => {
	it("default-exports the component, the same one as the named QRCode export", () => {
		expect(QRCodeDefault).toBeDefined();
		expect(QRCodeDefault).toBe(QRCode);
	});

	it("DEFAULT_QR_CODE_PROPS holds every optional prop with its documented default", () => {
		expect(Object.keys(DEFAULT_QR_CODE_PROPS).sort()).toEqual(Object.keys(EXPECTED_DEFAULTS).sort());
		expect({ ...DEFAULT_QR_CODE_PROPS }).toEqual(EXPECTED_DEFAULTS);
		expect(Object.keys(DEFAULT_QR_CODE_PROPS)).not.toContain("data");
	});

	it("DEFAULT_QR_CODE_PROPS is frozen", () => {
		expect(Object.isFrozen(DEFAULT_QR_CODE_PROPS)).toBe(true);
	});

	it("exports the download formats and every shape list", () => {
		expect(DOWNLOAD_FILE_FORMATS).toEqual(["svg", "png", "jpg", "jpeg", "webp"]);
		expect(SHAPES).toEqual(["square", "rounded", "extra-rounded", "circle", "leaf"]);
		expect(MODULES_SHAPES).toHaveLength(18);
		expect(ANCHORS_OUTER_SHAPES).toHaveLength(15);
		expect(ANCHORS_INNER_SHAPES).toHaveLength(18);
	});

	it("every shape of SHAPES is valid for each layer, and no list repeats a name", () => {
		[MODULES_SHAPES, ANCHORS_OUTER_SHAPES, ANCHORS_INNER_SHAPES].forEach((list: readonly string[]) => {
			SHAPES.forEach((shape) => expect(list).toContain(shape));
			expect(new Set(list).size).toBe(list.length);
		});
	});
});
