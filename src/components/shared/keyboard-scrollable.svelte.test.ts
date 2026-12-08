import { afterEach, describe, expect, it, vi } from "vitest";

import { keyboardScrollable } from "./keyboard-scrollable.js";
// ─── Helpers ────────────────────────────────────────────────────────────────────

interface Layout {
	clientHeight: number;
	scrollHeight: number;
}

interface FakeResizeObserver {
	callback: ResizeObserverCallback;
	isDisconnected: boolean;
	observed: Element[];
	trigger: () => void;
}

const MOUNTED_NODES: HTMLElement[] = [];

/** Creates an element attached to the document whose layout heights are read from the returned mutable object. */
function createScrollRegion(initialLayout: Layout): { layout: Layout; node: HTMLElement } {
	const NODE = document.createElement("div");
	const LAYOUT = { ...initialLayout };

	Object.defineProperty(NODE, "scrollHeight", { configurable: true, get: () => LAYOUT.scrollHeight });
	Object.defineProperty(NODE, "clientHeight", { configurable: true, get: () => LAYOUT.clientHeight });
	document.body.append(NODE);
	MOUNTED_NODES.push(NODE);

	return { layout: LAYOUT, node: NODE };
}

/** Lets pending MutationObserver callbacks run. */
async function flushObservers(): Promise<void> {
	await new Promise((resolve) => {
		setTimeout(resolve, 0);
	});
}

/** Installs a controllable ResizeObserver global and returns the instances it creates. */
function stubResizeObserver(): FakeResizeObserver[] {
	const INSTANCES: FakeResizeObserver[] = [];

	class ResizeObserverStub {
		constructor(callback: ResizeObserverCallback) {
			const INSTANCE: FakeResizeObserver = {
				callback,
				isDisconnected: false,
				observed: [],
				trigger: () => {
					callback([], this);
				},
			};

			INSTANCES.push(INSTANCE);
			this.#instance = INSTANCE;
		}

		readonly #instance: FakeResizeObserver;

		disconnect(): void {
			this.#instance.isDisconnected = true;
		}

		observe(target: Element): void {
			this.#instance.observed.push(target);
		}

		unobserve(target: Element): void {
			this.#instance.observed = this.#instance.observed.filter((element) => element !== target);
		}
	}

	vi.stubGlobal("ResizeObserver", ResizeObserverStub);

	return INSTANCES;
}

afterEach(() => {
	MOUNTED_NODES.splice(0).forEach((node) => {
		node.remove();
	});
});

// ─── Tests ──────────────────────────────────────────────────────────────────────

describe("keyboardScrollable on mount", () => {
	it("sets tabindex 0 when the content overflows", () => {
		const { node } = createScrollRegion({ clientHeight: 100, scrollHeight: 300 });

		keyboardScrollable(node);

		expect(node.getAttribute("tabindex")).toBe("0");
	});

	it("leaves no tabindex when the content fits", () => {
		const { node } = createScrollRegion({ clientHeight: 300, scrollHeight: 100 });

		keyboardScrollable(node);

		expect(node.hasAttribute("tabindex")).toBe(false);
	});

	it("removes a pre-existing tabindex when the content fits", () => {
		const { node } = createScrollRegion({ clientHeight: 300, scrollHeight: 100 });
		node.setAttribute("tabindex", "-1");

		keyboardScrollable(node);

		expect(node.hasAttribute("tabindex")).toBe(false);
	});

	it("replaces a pre-existing tabindex with 0 when the content overflows", () => {
		const { node } = createScrollRegion({ clientHeight: 100, scrollHeight: 300 });
		node.setAttribute("tabindex", "-1");

		keyboardScrollable(node);

		expect(node.getAttribute("tabindex")).toBe("0");
	});
});

describe("keyboardScrollable boundary", () => {
	it("leaves no tabindex when scrollHeight equals clientHeight", () => {
		const { node } = createScrollRegion({ clientHeight: 200, scrollHeight: 200 });

		keyboardScrollable(node);

		expect(node.hasAttribute("tabindex")).toBe(false);
	});

	it("sets tabindex 0 when scrollHeight exceeds clientHeight by 1", () => {
		const { node } = createScrollRegion({ clientHeight: 200, scrollHeight: 201 });

		keyboardScrollable(node);

		expect(node.getAttribute("tabindex")).toBe("0");
	});
});

describe("keyboardScrollable descendant changes", () => {
	it("adds tabindex 0 after a child is appended that makes the content overflow", async () => {
		const { layout, node } = createScrollRegion({ clientHeight: 200, scrollHeight: 200 });
		keyboardScrollable(node);

		layout.scrollHeight = 500;
		node.append(document.createElement("p"));
		await flushObservers();

		expect(node.getAttribute("tabindex")).toBe("0");
	});

	it("removes tabindex after a child is removed and the content fits again", async () => {
		const { layout, node } = createScrollRegion({ clientHeight: 200, scrollHeight: 500 });
		const CHILD = document.createElement("p");
		node.append(CHILD);
		keyboardScrollable(node);

		layout.scrollHeight = 150;
		CHILD.remove();
		await flushObservers();

		expect(node.hasAttribute("tabindex")).toBe(false);
	});

	it("re-evaluates when a deeply nested descendant is added", async () => {
		const { layout, node } = createScrollRegion({ clientHeight: 200, scrollHeight: 100 });
		const OUTER = document.createElement("div");
		const INNER = document.createElement("div");
		OUTER.append(INNER);
		node.append(OUTER);
		keyboardScrollable(node);

		layout.scrollHeight = 400;
		INNER.append(document.createElement("span"));
		await flushObservers();

		expect(node.getAttribute("tabindex")).toBe("0");
	});

	it("re-evaluates when a deeply nested descendant is removed", async () => {
		const { layout, node } = createScrollRegion({ clientHeight: 200, scrollHeight: 400 });
		const OUTER = document.createElement("div");
		const LEAF = document.createElement("span");
		OUTER.append(LEAF);
		node.append(OUTER);
		keyboardScrollable(node);

		layout.scrollHeight = 100;
		LEAF.remove();
		await flushObservers();

		expect(node.hasAttribute("tabindex")).toBe(false);
	});
});

describe("keyboardScrollable with ResizeObserver", () => {
	it("observes the element", () => {
		const INSTANCES = stubResizeObserver();
		const { node } = createScrollRegion({ clientHeight: 200, scrollHeight: 100 });

		keyboardScrollable(node);

		expect(INSTANCES.flatMap((instance) => instance.observed)).toContain(node);
	});

	it("adds tabindex 0 when a resize makes the content overflow", () => {
		const INSTANCES = stubResizeObserver();
		const { layout, node } = createScrollRegion({ clientHeight: 200, scrollHeight: 200 });
		keyboardScrollable(node);

		layout.clientHeight = 50;
		INSTANCES.forEach((instance) => {
			instance.trigger();
		});

		expect(node.getAttribute("tabindex")).toBe("0");
	});

	it("removes tabindex when a resize makes the content fit", () => {
		const INSTANCES = stubResizeObserver();
		const { layout, node } = createScrollRegion({ clientHeight: 200, scrollHeight: 300 });
		keyboardScrollable(node);

		layout.clientHeight = 300;
		INSTANCES.forEach((instance) => {
			instance.trigger();
		});

		expect(node.hasAttribute("tabindex")).toBe(false);
	});
});

describe("keyboardScrollable without ResizeObserver", () => {
	it("mounts without throwing", () => {
		vi.stubGlobal("ResizeObserver", undefined);
		const { node } = createScrollRegion({ clientHeight: 100, scrollHeight: 300 });

		expect(() => keyboardScrollable(node)).not.toThrow();
		expect(node.getAttribute("tabindex")).toBe("0");
	});

	it("still re-evaluates on descendant changes", async () => {
		vi.stubGlobal("ResizeObserver", undefined);
		const { layout, node } = createScrollRegion({ clientHeight: 200, scrollHeight: 100 });
		keyboardScrollable(node);

		layout.scrollHeight = 400;
		node.append(document.createElement("p"));
		await flushObservers();

		expect(node.getAttribute("tabindex")).toBe("0");
	});
});

describe("keyboardScrollable cleanup", () => {
	it("returns a cleanup function", () => {
		const { node } = createScrollRegion({ clientHeight: 200, scrollHeight: 100 });

		expect(typeof keyboardScrollable(node)).toBe("function");
	});

	it("ignores descendant changes after cleanup", async () => {
		const { layout, node } = createScrollRegion({ clientHeight: 200, scrollHeight: 100 });
		const CLEANUP = keyboardScrollable(node);

		CLEANUP();
		layout.scrollHeight = 400;
		node.append(document.createElement("p"));
		await flushObservers();

		expect(node.hasAttribute("tabindex")).toBe(false);
	});

	it("keeps an overflowing region's tabindex after cleanup when the content then fits", async () => {
		const { layout, node } = createScrollRegion({ clientHeight: 200, scrollHeight: 400 });
		const CHILD = document.createElement("p");
		node.append(CHILD);
		const CLEANUP = keyboardScrollable(node);

		CLEANUP();
		layout.scrollHeight = 100;
		CHILD.remove();
		await flushObservers();

		expect(node.getAttribute("tabindex")).toBe("0");
	});

	it("disconnects the ResizeObserver", () => {
		const INSTANCES = stubResizeObserver();
		const { node } = createScrollRegion({ clientHeight: 200, scrollHeight: 100 });
		const CLEANUP = keyboardScrollable(node);

		CLEANUP();

		expect([INSTANCES.length > 0, INSTANCES.every((instance) => instance.isDisconnected)]).toEqual([true, true]);
	});

	it("cleans up without throwing where ResizeObserver is missing", () => {
		vi.stubGlobal("ResizeObserver", undefined);
		const { node } = createScrollRegion({ clientHeight: 200, scrollHeight: 100 });
		const CLEANUP = keyboardScrollable(node);

		expect(() => {
			CLEANUP();
		}).not.toThrow();
	});
});

describe("keyboardScrollable leaves other attributes untouched", () => {
	it("preserves class, role, aria-labelledby and data-* across mount and re-evaluation", async () => {
		const { layout, node } = createScrollRegion({ clientHeight: 200, scrollHeight: 100 });
		const ATTRIBUTES = {
			"aria-labelledby": "region-title",
			class: "code-block scroller",
			"data-language": "svelte",
			role: "region",
		} as const;
		Object.entries(ATTRIBUTES).forEach(([name, value]) => {
			node.setAttribute(name, value);
		});

		keyboardScrollable(node);

		layout.scrollHeight = 400;
		node.append(document.createElement("p"));
		await flushObservers();

		expect(node.getAttribute("tabindex")).toBe("0");
		expect(node.getAttributeNames().sort()).toEqual(["aria-labelledby", "class", "data-language", "role", "tabindex"]);
		expect(Object.fromEntries(Object.keys(ATTRIBUTES).map((name) => [name, node.getAttribute(name)]))).toEqual({
			"aria-labelledby": "region-title",
			class: "code-block scroller",
			"data-language": "svelte",
			role: "region",
		});
	});
});
