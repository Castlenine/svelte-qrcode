import { assertInvariant } from "#lib/qrcode/invariant.js";

import { multiplyInGaloisField } from "./galois-field.js";

// ─── Generator polynomial ───────────────────────────────────────────────────────

/** Error correction codewords per block range over every version and level (ISO/IEC 18004 Table 9). */
const MIN_DEGREE = 7;
const MAX_DEGREE = 30;

/** One entry per degree at most, so its size is capped at MAX_DEGREE - MIN_DEGREE + 1. */
const GENERATOR_POLYNOMIAL_CACHE = new Map<number, Uint8Array>();

/**
 * Computes the coefficients of (x - α^0)(x - α^1)…(x - α^(degree-1)), highest power first, without the
 * leading coefficient (always 1).
 * @param degree - Number of error correction codewords per block (7–30).
 * @returns `degree` coefficients; shared from the cache, never mutate it.
 */
function getGeneratorPolynomial(degree: number): Uint8Array {
	assertInvariant(
		Number.isInteger(degree) && degree >= MIN_DEGREE && degree <= MAX_DEGREE,
		`generator polynomial degree ${degree} is outside ${MIN_DEGREE}..${MAX_DEGREE}`,
	);

	const CACHED_POLYNOMIAL = GENERATOR_POLYNOMIAL_CACHE.get(degree);

	if (CACHED_POLYNOMIAL) return CACHED_POLYNOMIAL;

	const COEFFICIENTS = new Uint8Array(degree);
	let root = 1;

	COEFFICIENTS[degree - 1] = 1;

	for (let factorIndex = 0; factorIndex < degree; factorIndex++) {
		for (let coefficientIndex = 0; coefficientIndex < degree; coefficientIndex++) {
			const NEXT_COEFFICIENT = coefficientIndex + 1 < degree ? COEFFICIENTS[coefficientIndex + 1] : 0;

			COEFFICIENTS[coefficientIndex] = multiplyInGaloisField(COEFFICIENTS[coefficientIndex], root) ^ NEXT_COEFFICIENT;
		}

		root = multiplyInGaloisField(root, 0x02);
	}

	assertInvariant(COEFFICIENTS[degree - 1] !== 0, "generator polynomial constant term must be non-zero");

	GENERATOR_POLYNOMIAL_CACHE.set(degree, COEFFICIENTS);

	return COEFFICIENTS;
}

// ─── Error correction codewords ─────────────────────────────────────────────────

/**
 * Computes the Reed-Solomon error correction codewords of one block: the remainder of the data polynomial
 * multiplied by x^degree, divided by the generator polynomial.
 * @param options - Data codewords of the block and the number of error correction codewords to produce.
 * @returns `degree` error correction codewords.
 */
function computeErrorCorrectionCodewords({
	dataCodewords,
	degree,
}: {
	dataCodewords: Uint8Array;
	degree: number;
}): Uint8Array {
	assertInvariant(dataCodewords.length > 0, "a Reed-Solomon block needs at least one data codeword");

	const GENERATOR = getGeneratorPolynomial(degree);
	const REMAINDER = new Uint8Array(degree);

	for (const DATA_CODEWORD of dataCodewords) {
		const FACTOR = DATA_CODEWORD ^ REMAINDER[0];

		REMAINDER.copyWithin(0, 1);
		REMAINDER[degree - 1] = 0;

		for (let coefficientIndex = 0; coefficientIndex < degree; coefficientIndex++) {
			REMAINDER[coefficientIndex] ^= multiplyInGaloisField(GENERATOR[coefficientIndex], FACTOR);
		}
	}

	assertInvariant(REMAINDER.length === degree, "remainder length must equal the generator degree");

	return REMAINDER;
}

export { computeErrorCorrectionCodewords };
