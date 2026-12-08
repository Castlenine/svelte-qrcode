/**
 * Throws when an internal invariant of the encoder, renderer or build does not hold. Reserved for programmer errors
 * and impossible states — invalid consumer input is rejected earlier with a descriptive error.
 * @param condition - Invariant that must be true.
 * @param message - Description of the violated invariant.
 * @throws {Error} When `condition` is false.
 */
function assertInvariant(condition: boolean, message: string): asserts condition {
	if (!condition) throw new Error(`svelte-qrcode invariant violated: ${message}`);
}

export { assertInvariant };
