import { assertInvariant } from "#lib/qrcode/invariant.js";

// ─── GF(256) tables ─────────────────────────────────────────────────────────────

/** Primitive polynomial x^8 + x^4 + x^3 + x^2 + 1 of the QR Code Galois field (ISO/IEC 18004 §7.5.2). */
const PRIMITIVE_POLYNOMIAL = 0x11d;
const FIELD_ORDER = 255;

/**
 * Builds the exponent and logarithm tables of GF(256). The exponent table is doubled so a product of two
 * logarithms indexes it without a modulo.
 * @returns `exponents[n]` = α^n for n in 0..509, `logarithms[value]` = n such that α^n = value.
 */
function buildGaloisFieldTables(): { exponents: Uint8Array; logarithms: Uint8Array } {
	const EXPONENTS = new Uint8Array(FIELD_ORDER * 2);
	const LOGARITHMS = new Uint8Array(FIELD_ORDER + 1);
	let value = 1;

	for (let exponent = 0; exponent < FIELD_ORDER; exponent++) {
		EXPONENTS[exponent] = value;
		EXPONENTS[exponent + FIELD_ORDER] = value;
		LOGARITHMS[value] = exponent;
		value <<= 1;

		if (value > 0xff) value ^= PRIMITIVE_POLYNOMIAL;
	}

	assertInvariant(value === 1, "α^255 must equal 1 for a primitive polynomial");
	assertInvariant(EXPONENTS[FIELD_ORDER - 1] === 0x8e, "α^254 must equal 0x8e (the inverse of α)");

	return { exponents: EXPONENTS, logarithms: LOGARITHMS };
}

const GALOIS_FIELD_TABLES = buildGaloisFieldTables();

// ─── Arithmetic ─────────────────────────────────────────────────────────────────

/**
 * Multiplies two GF(256) elements.
 * @param left - Field element (0–255).
 * @param right - Field element (0–255).
 * @returns The product in GF(256).
 */
function multiplyInGaloisField(left: number, right: number): number {
	if (left === 0 || right === 0) return 0;

	return GALOIS_FIELD_TABLES.exponents[GALOIS_FIELD_TABLES.logarithms[left] + GALOIS_FIELD_TABLES.logarithms[right]];
}

export { multiplyInGaloisField };
