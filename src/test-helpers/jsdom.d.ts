// Minimal typing of the `jsdom` dev dependency (it ships no types): only what the render test helpers use

declare module "jsdom" {
	type JsdomWindow = Pick<typeof globalThis, "DOMParser" | "XMLSerializer">;

	class JSDOM {
		constructor(html?: string);
		readonly window: JsdomWindow;
	}

	export { JSDOM };
}
