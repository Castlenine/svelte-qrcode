import { describe, expect, it } from "vitest";

import { assertInvariant } from "./invariant.js";

describe("assertInvariant", () => {
	it("throws an Error with the prefixed message when the condition is false", () => {
		expect(() => assertInvariant(false, "matrix size mismatch")).toThrow(
			new Error("svelte-qrcode invariant violated: matrix size mismatch"),
		);
	});

	it("throws an instance of Error", () => {
		expect(() => assertInvariant(false, "x")).toThrow(Error);
	});

	it("does not throw when the condition is true", () => {
		expect(() => assertInvariant(true, "never shown")).not.toThrow();
	});
});
