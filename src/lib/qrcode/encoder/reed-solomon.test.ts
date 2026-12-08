import { describe, expect, it } from "vitest";

import { computeErrorCorrectionCodewords } from "./reed-solomon.js";

describe("computeErrorCorrectionCodewords", () => {
	it('matches ISO/IEC 18004:2006 Annex I ("01234567", version 1-M)', () => {
		const DATA_CODEWORDS = Uint8Array.from([
			0x10, 0x20, 0x0c, 0x56, 0x61, 0x80, 0xec, 0x11, 0xec, 0x11, 0xec, 0x11, 0xec, 0x11, 0xec, 0x11,
		]);

		const RESULT = computeErrorCorrectionCodewords({ dataCodewords: DATA_CODEWORDS, degree: 10 });

		expect([...RESULT]).toEqual([0xa5, 0x24, 0xd4, 0xc1, 0xed, 0x36, 0xc7, 0x87, 0x2c, 0x55]);
	});

	it('matches the Thonky "HELLO WORLD" version 1-M vector', () => {
		const DATA_CODEWORDS = Uint8Array.from([32, 91, 11, 120, 209, 114, 220, 77, 67, 64, 236, 17, 236, 17, 236, 17]);

		const RESULT = computeErrorCorrectionCodewords({ dataCodewords: DATA_CODEWORDS, degree: 10 });

		expect([...RESULT]).toEqual([196, 35, 39, 119, 235, 215, 231, 226, 93, 23]);
	});

	it("returns exactly degree codewords and leaves the input untouched", () => {
		const DATA_CODEWORDS = Uint8Array.from([32, 91, 11, 120, 209, 114, 220, 77, 67, 64, 236, 17, 236, 17, 236, 17]);
		const SNAPSHOT = [...DATA_CODEWORDS];

		const RESULT = computeErrorCorrectionCodewords({ dataCodewords: DATA_CODEWORDS, degree: 10 });

		expect(RESULT.length).toBe(10);
		expect([...DATA_CODEWORDS]).toEqual(SNAPSHOT);
	});
});
