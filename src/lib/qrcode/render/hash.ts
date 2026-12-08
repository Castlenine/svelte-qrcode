// ─── Deterministic hashing ──────────────────────────────────────────────────────
// Server and client renders must produce identical markup (hydration), so every "random-looking" variation and
// every generated id derives from these pure hashes — never from `Math.random` or a counter.

const FNV_OFFSET_BASIS = 0x811c9dc5;
const FNV_PRIME = 0x01000193;
const SECOND_HASH_SEED = 0x9e3779b9;
const SECOND_HASH_MULTIPLIER = 0x5bd1e995;
const HASH_RADIX = 36;
/** Length of 2^32 - 1 in base 36. */
const HASHED_PART_LENGTH = 7;

/**
 * Hashes two integers into a well-mixed unsigned 32-bit integer.
 * @param first - First integer (e.g. a module row or an anchor position index).
 * @param second - Second integer (e.g. a module column or a salt).
 * @returns Unsigned 32-bit hash.
 */
function hashIntegerPair(first: number, second: number): number {
	const SEED = Math.imul(first | 0, 0x27d4eb2d) ^ (second | 0);
	const FIRST_MIX = Math.imul(SEED ^ (SEED >>> 15), 0x85ebca6b);
	const SECOND_MIX = Math.imul(FIRST_MIX ^ (FIRST_MIX >>> 13), 0xc2b2ae35);

	return (SECOND_MIX ^ (SECOND_MIX >>> 16)) >>> 0;
}

/**
 * Maps an unsigned 32-bit hash to a number in a range.
 * @param hash - Unsigned 32-bit hash.
 * @param min - Lower bound (inclusive).
 * @param max - Upper bound (inclusive).
 * @returns A number from `min` to `max`.
 */
function hashToRange(hash: number, min: number, max: number): number {
	return min + ((hash % 1001) / 1000) * (max - min);
}

/**
 * Hashes a string into a short identifier (two independent 32-bit hashes, base 36).
 * @param value - String to hash.
 * @returns Lowercase alphanumeric identifier.
 */
function hashString(value: string): string {
	let firstHash = FNV_OFFSET_BASIS;
	let secondHash = SECOND_HASH_SEED;

	for (let index = 0; index < value.length; index++) {
		const CODE = value.charCodeAt(index);

		firstHash = Math.imul(firstHash ^ CODE, FNV_PRIME);
		secondHash = Math.imul(secondHash ^ CODE, SECOND_HASH_MULTIPLIER);
		secondHash ^= secondHash >>> 15;
	}

	return [firstHash, secondHash]
		.map((hash) => (hash >>> 0).toString(HASH_RADIX).padStart(HASHED_PART_LENGTH, "0"))
		.join("");
}

export { hashIntegerPair, hashString, hashToRange };
