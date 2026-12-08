import type { PackageVersion } from "./options.js";

import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/svelte";

import InstallTabs from "./InstallTabs.svelte";

// ─── Fixtures ───────────────────────────────────────────────────────────────────

const MANAGERS = ["npm", "pnpm", "yarn", "bun"] as const;

const V4_COMMANDS = {
	bun: "bun add --dev @castlenine/svelte-qrcode",
	npm: "npm install --save-dev @castlenine/svelte-qrcode",
	pnpm: "pnpm add --save-dev @castlenine/svelte-qrcode",
	yarn: "yarn add --dev @castlenine/svelte-qrcode",
} as const;

const V3_COMMANDS = {
	bun: "bun add --dev @castlenine/svelte-qrcode@legacy",
	npm: "npm install --save-dev @castlenine/svelte-qrcode@legacy",
	pnpm: "pnpm add --save-dev @castlenine/svelte-qrcode@legacy",
	yarn: "yarn add --dev @castlenine/svelte-qrcode@legacy",
} as const;

// ─── Helpers ────────────────────────────────────────────────────────────────────

/** Renders the tabs for `version`. */
function renderTabs(version: PackageVersion): ReturnType<typeof render<typeof InstallTabs>> {
	return render(InstallTabs, { version });
}

/** The tab named after a package manager. */
function getTab(name: (typeof MANAGERS)[number]): HTMLElement {
	return screen.getByRole("tab", { name });
}

/** Names of the tabs whose `aria-selected` is `"true"`. */
function selectedTabNames(): string[] {
	return screen
		.getAllByRole("tab")
		.filter((tab) => tab.getAttribute("aria-selected") === "true")
		.map((tab) => tab.textContent.trim());
}

/**
 * Which of the given commands appear whole in the rendered output. An occurrence that runs on into `@` does not
 * count, since every v4 command is the start of its v3 counterpart.
 */
function shownCommands(container: HTMLElement, commands: Record<string, string>): string[] {
	const TEXT = container.textContent;

	return Object.values(commands).filter((command) =>
		TEXT.split(command)
			.slice(1)
			.some((rest) => !rest.startsWith("@")),
	);
}

/** Every command of both versions. */
const ALL_COMMANDS = { ...V3_COMMANDS, ...Object.fromEntries(MANAGERS.map((key) => [`v4-${key}`, V4_COMMANDS[key]])) };

/** Installs a `navigator.clipboard.writeText` spy. */
function stubClipboard(): ReturnType<typeof vi.fn> {
	const WRITE_TEXT = vi.fn().mockResolvedValue(undefined);

	Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: WRITE_TEXT } });

	return WRITE_TEXT;
}

afterEach(() => {
	Reflect.deleteProperty(navigator, "clipboard");
});

// ─── Structure ──────────────────────────────────────────────────────────────────

describe("InstallTabs structure", () => {
	it("should render a tab list with the npm, pnpm, yarn and bun tabs in that order", () => {
		renderTabs("v4");

		expect([
			screen.getAllByRole("tablist").length,
			screen.getAllByRole("tab").map((tab) => tab.textContent.trim()),
		]).toEqual([1, [...MANAGERS]]);
	});

	it("should select exactly one tab on mount", () => {
		renderTabs("v4");

		expect(selectedTabNames()).toHaveLength(1);
	});

	it("should mark every other tab as not selected", () => {
		renderTabs("v4");

		const UNSELECTED = screen.getAllByRole("tab").filter((tab) => tab.getAttribute("aria-selected") !== "true");

		expect(UNSELECTED.map((tab) => tab.getAttribute("aria-selected"))).toEqual(["false", "false", "false"]);
	});

	it("should render a copy button", () => {
		renderTabs("v4");

		expect(screen.getAllByRole("button", { name: /copy/i }).length).toBeGreaterThan(0);
	});
});

// ─── Commands ───────────────────────────────────────────────────────────────────

describe("InstallTabs commands", () => {
	it.each(MANAGERS)("should show the v4 %s command once its tab is selected", async (manager) => {
		const { container } = renderTabs("v4");

		await fireEvent.click(getTab(manager));

		expect([selectedTabNames(), shownCommands(container, ALL_COMMANDS)]).toEqual([[manager], [V4_COMMANDS[manager]]]);
	});

	it.each(MANAGERS)("should show the v3 %s command, installing the legacy dist-tag", async (manager) => {
		const { container } = renderTabs("v3");

		await fireEvent.click(getTab(manager));

		expect([selectedTabNames(), shownCommands(container, ALL_COMMANDS)]).toEqual([[manager], [V3_COMMANDS[manager]]]);
	});

	it("should never show the legacy dist-tag for v4", async () => {
		const { container } = renderTabs("v4");
		const TEXTS: string[] = [];

		for (const manager of MANAGERS) {
			await fireEvent.click(getTab(manager));
			TEXTS.push(container.textContent);
		}

		expect(TEXTS.filter((text) => text.includes("@legacy"))).toEqual([]);
	});

	it("should copy the command of the selected tab", async () => {
		const WRITE_TEXT = stubClipboard();
		renderTabs("v3");

		await fireEvent.click(getTab("yarn"));
		await fireEvent.click(screen.getAllByRole("button", { name: /copy/i })[0]);

		await vi.waitFor(() => {
			expect(WRITE_TEXT.mock.calls).toEqual([[V3_COMMANDS.yarn]]);
		});
	});
});

// ─── Version change ─────────────────────────────────────────────────────────────

describe("InstallTabs version change", () => {
	it("should keep the selected tab and show its command for the new version", async () => {
		const { container, rerender } = renderTabs("v4");

		await fireEvent.click(getTab("bun"));
		await rerender({ version: "v3" });

		expect([selectedTabNames(), shownCommands(container, ALL_COMMANDS)]).toEqual([["bun"], [V3_COMMANDS.bun]]);
	});

	it("should switch back from v3 to v4 on the same tab", async () => {
		const { container, rerender } = renderTabs("v3");

		await fireEvent.click(getTab("pnpm"));
		await rerender({ version: "v4" });

		expect([
			selectedTabNames(),
			shownCommands(container, ALL_COMMANDS),
			container.textContent.includes("@legacy"),
		]).toEqual([["pnpm"], [V4_COMMANDS.pnpm], false]);
	});

	it("should copy the command of the new version after a version change", async () => {
		const WRITE_TEXT = stubClipboard();
		const { rerender } = renderTabs("v4");

		await fireEvent.click(getTab("npm"));
		await rerender({ version: "v3" });
		await fireEvent.click(screen.getAllByRole("button", { name: /copy/i })[0]);

		await vi.waitFor(() => {
			expect(WRITE_TEXT.mock.calls).toEqual([[V3_COMMANDS.npm]]);
		});
	});
});

// ─── Keyboard ───────────────────────────────────────────────────────────────────

describe("InstallTabs keyboard", () => {
	it("should move to the next tab with ArrowRight", async () => {
		renderTabs("v4");
		await fireEvent.click(getTab("npm"));

		await fireEvent.keyDown(getTab("npm"), { key: "ArrowRight" });

		expect(selectedTabNames()).toEqual(["pnpm"]);
	});

	it("should wrap from the last tab to the first with ArrowRight", async () => {
		renderTabs("v4");
		await fireEvent.click(getTab("bun"));

		await fireEvent.keyDown(getTab("bun"), { key: "ArrowRight" });

		expect(selectedTabNames()).toEqual(["npm"]);
	});

	it("should move to the previous tab with ArrowLeft", async () => {
		renderTabs("v4");
		await fireEvent.click(getTab("yarn"));

		await fireEvent.keyDown(getTab("yarn"), { key: "ArrowLeft" });

		expect(selectedTabNames()).toEqual(["pnpm"]);
	});

	it("should wrap from the first tab to the last with ArrowLeft", async () => {
		renderTabs("v4");
		await fireEvent.click(getTab("npm"));

		await fireEvent.keyDown(getTab("npm"), { key: "ArrowLeft" });

		expect(selectedTabNames()).toEqual(["bun"]);
	});

	it("should jump to the first tab with Home", async () => {
		renderTabs("v4");
		await fireEvent.click(getTab("yarn"));

		await fireEvent.keyDown(getTab("yarn"), { key: "Home" });

		expect(selectedTabNames()).toEqual(["npm"]);
	});

	it("should jump to the last tab with End", async () => {
		renderTabs("v4");
		await fireEvent.click(getTab("pnpm"));

		await fireEvent.keyDown(getTab("pnpm"), { key: "End" });

		expect(selectedTabNames()).toEqual(["bun"]);
	});

	it("should walk every tab with ArrowRight and show each command in turn", async () => {
		const { container } = renderTabs("v3");
		await fireEvent.click(getTab("npm"));
		const SEEN: string[][] = [];

		for (const manager of MANAGERS) {
			SEEN.push(shownCommands(container, V3_COMMANDS));
			await fireEvent.keyDown(getTab(manager), { key: "ArrowRight" });
		}

		expect(SEEN).toEqual(MANAGERS.map((manager) => [V3_COMMANDS[manager]]));
	});

	it("should ignore other keys", async () => {
		renderTabs("v4");
		await fireEvent.click(getTab("pnpm"));

		await fireEvent.keyDown(getTab("pnpm"), { key: "a" });

		expect(selectedTabNames()).toEqual(["pnpm"]);
	});
});
