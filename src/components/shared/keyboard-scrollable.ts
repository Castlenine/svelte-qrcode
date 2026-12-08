import type { ActionReturn } from "svelte/action";

/**
 * Svelte action making a scroll region keyboard-focusable (`tabindex="0"`) exactly while its content overflows
 * vertically, and removing the `tabindex` attribute otherwise. WCAG 2.1.1 (Keyboard): a scrollable region with no
 * focusable content must itself be focusable so keyboard users can scroll it.
 *
 * Re-checks the overflow when the element's descendants change and, where `ResizeObserver` exists, when the element
 * resizes. Actions only run in the browser, so no SSR guard is needed.
 * @param node - Scroll region element.
 * @returns The action lifecycle, whose `destroy` disconnects every observer.
 */
function keyboardScrollable(node: HTMLElement): ActionReturn {
	function updateTabIndex(): void {
		if (node.scrollHeight > node.clientHeight) {
			node.setAttribute("tabindex", "0");

			return;
		}

		node.removeAttribute("tabindex");
	}

	const MUTATION_OBSERVER = new MutationObserver(updateTabIndex);
	MUTATION_OBSERVER.observe(node, { childList: true, subtree: true });

	const RESIZE_OBSERVER = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(updateTabIndex);
	RESIZE_OBSERVER?.observe(node);

	updateTabIndex();

	return {
		destroy(): void {
			MUTATION_OBSERVER.disconnect();
			RESIZE_OBSERVER?.disconnect();
		},
	};
}

export { keyboardScrollable };
