import type { EventLogEntry, LoggedEvent } from "./event-log.js";

import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { formatEventTime, MAX_EVENT_LOG_ENTRIES, prependEventLogEntry } from "./event-log.js";

// ─── Fixtures ─────────────────────────────────────────────────────────────────

// 2026-12-07 12:34:56 UTC is 18:19:56 in Kathmandu (UTC+05:45, no daylight saving time)
const FIXED_INSTANT = new Date(Date.UTC(2026, 11, 7, 12, 34, 56));
const NON_UTC_TIME_ZONE = "Asia/Kathmandu";
const KATHMANDU_OFFSET_IN_MINUTES = -345;
const EVENT_LOG_MODULE_PATH = fileURLToPath(new URL("event-log.ts", import.meta.url));

const GENERATED_EVENT: LoggedEvent = { detail: '{"version":4}', name: "qrCodeGenerated" };

// ─── Helpers ──────────────────────────────────────────────────────────────────

/** A log of `count` entries, newest first, with ids `count - 1` down to `0`. */
function makeLog(count: number): EventLogEntry[] {
	return Array.from({ length: count }, (_, index) => ({
		detail: `detail ${count - 1 - index}`,
		id: count - 1 - index,
		name: `event ${count - 1 - index}`,
		time: "00:00:00",
	}));
}

// ─── Tests ────────────────────────────────────────────────────────────────────

describe("MAX_EVENT_LOG_ENTRIES", () => {
	it("caps the log at 256 entries", () => {
		expect(MAX_EVENT_LOG_ENTRIES).toBe(256);
	});
});

describe("prependEventLogEntry", () => {
	it("puts the new entry first and keeps the previous entries in their order", () => {
		const LOG = makeLog(3);

		const RESULT = prependEventLogEntry(LOG, GENERATED_EVENT, FIXED_INSTANT);

		expect(RESULT.map((entry) => entry.name)).toEqual(["qrCodeGenerated", "event 2", "event 1", "event 0"]);
		expect(RESULT.slice(1)).toEqual(makeLog(3));
	});

	it("does not mutate the input log and returns a new array", () => {
		const LOG = makeLog(2);
		const SNAPSHOT = structuredClone(LOG);

		const RESULT = prependEventLogEntry(LOG, GENERATED_EVENT, FIXED_INSTANT);

		expect(LOG).toEqual(SNAPSHOT);
		expect(LOG).toHaveLength(2);
		expect(RESULT).not.toBe(LOG);
	});

	it("does not mutate a full input log when the oldest entry is dropped", () => {
		const LOG = makeLog(MAX_EVENT_LOG_ENTRIES);

		prependEventLogEntry(LOG, GENERATED_EVENT, FIXED_INSTANT);

		expect(LOG).toHaveLength(MAX_EVENT_LOG_ENTRIES);
		expect(LOG.at(-1)?.id).toBe(0);
	});

	it("carries the event name and detail", () => {
		const [ENTRY] = prependEventLogEntry(
			[],
			{ detail: "Data is too long", name: "qrCodeGenerationFailed" },
			FIXED_INSTANT,
		);

		expect(ENTRY.name).toBe("qrCodeGenerationFailed");
		expect(ENTRY.detail).toBe("Data is too long");
	});

	it("keeps an empty detail as an empty string", () => {
		const [ENTRY] = prependEventLogEntry(makeLog(1), { detail: "", name: "qrCodeRegeneratedWithLogo" }, FIXED_INSTANT);

		expect(ENTRY.detail).toBe("");
		expect(ENTRY.name).toBe("qrCodeRegeneratedWithLogo");
	});

	it("stamps the entry with the formatted time of the given date", () => {
		const OTHER_INSTANT = new Date(Date.UTC(2026, 0, 2, 3, 4, 5));

		const [ENTRY] = prependEventLogEntry([], GENERATED_EVENT, OTHER_INSTANT);

		expect(ENTRY.time).toBe(formatEventTime(OTHER_INSTANT));
		expect(ENTRY.time).not.toBe(formatEventTime(FIXED_INSTANT));
	});

	describe("id", () => {
		it("is 0 for the first entry of an empty log", () => {
			const [ENTRY] = prependEventLogEntry([], GENERATED_EVENT, FIXED_INSTANT);

			expect(ENTRY.id).toBe(0);
		});

		it("is one more than the id of the current newest entry", () => {
			const LOG = makeLog(3);

			const [ENTRY] = prependEventLogEntry(LOG, GENERATED_EVENT, FIXED_INSTANT);

			expect(ENTRY.id).toBe(3);
		});

		it("follows the newest entry, not the log length", () => {
			const LOG: EventLogEntry[] = [
				{ detail: "", id: 41, name: "b", time: "00:00:01" },
				{ detail: "", id: 7, name: "a", time: "00:00:00" },
			];

			const [ENTRY] = prependEventLogEntry(LOG, GENERATED_EVENT, FIXED_INSTANT);

			expect(ENTRY.id).toBe(42);
		});

		it("increments across successive events", () => {
			const FIRST = prependEventLogEntry([], GENERATED_EVENT, FIXED_INSTANT);
			const SECOND = prependEventLogEntry(FIRST, GENERATED_EVENT, FIXED_INSTANT);
			const THIRD = prependEventLogEntry(SECOND, GENERATED_EVENT, FIXED_INSTANT);

			expect(THIRD.map((entry) => entry.id)).toEqual([2, 1, 0]);
		});

		it("restarts at 0 after the log is cleared", () => {
			const BEFORE_CLEAR = prependEventLogEntry(makeLog(5), GENERATED_EVENT, FIXED_INSTANT);

			const [ENTRY] = prependEventLogEntry([], GENERATED_EVENT, FIXED_INSTANT);

			expect(BEFORE_CLEAR[0]?.id).toBe(5);
			expect(ENTRY.id).toBe(0);
		});
	});

	describe("cap", () => {
		it("grows a log of 255 entries to 256 without dropping any", () => {
			const LOG = makeLog(MAX_EVENT_LOG_ENTRIES - 1);

			const RESULT = prependEventLogEntry(LOG, GENERATED_EVENT, FIXED_INSTANT);

			expect(RESULT).toHaveLength(256);
			expect(RESULT[0]?.id).toBe(255);
			expect(RESULT.at(-1)?.id).toBe(0);
		});

		it("keeps a full log at 256 entries and drops the oldest one", () => {
			const LOG = makeLog(MAX_EVENT_LOG_ENTRIES);

			const RESULT = prependEventLogEntry(LOG, GENERATED_EVENT, FIXED_INSTANT);

			expect(RESULT).toHaveLength(256);
			expect(RESULT[0]?.id).toBe(256);
			expect(RESULT[0]?.name).toBe("qrCodeGenerated");
			expect(RESULT[1]?.id).toBe(255);
			expect(RESULT.at(-1)?.id).toBe(1);
			expect(RESULT.some((entry) => entry.id === 0)).toBe(false);
		});

		it("trims an input longer than 256 entries back to 256", () => {
			const LOG = makeLog(300);

			const RESULT = prependEventLogEntry(LOG, GENERATED_EVENT, FIXED_INSTANT);

			expect(RESULT).toHaveLength(256);
			expect(RESULT[0]?.id).toBe(300);
			expect(RESULT.at(-1)?.id).toBe(45);
		});
	});
});

describe("formatEventTime", () => {
	it("formats like toLocaleTimeString in the default locale", () => {
		expect(formatEventTime(FIXED_INSTANT)).toBe(FIXED_INSTANT.toLocaleTimeString());
	});

	it("gives different strings for different seconds", () => {
		const ONE_SECOND_LATER = new Date(FIXED_INSTANT.getTime() + 1000);

		expect(formatEventTime(ONE_SECOND_LATER)).not.toBe(formatEventTime(FIXED_INSTANT));
	});

	it("formats in the time zone of the host, as resolved by Intl", () => {
		const HOST_TIME_ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;

		expect(formatEventTime(FIXED_INSTANT)).toBe(
			FIXED_INSTANT.toLocaleTimeString(undefined, { timeZone: HOST_TIME_ZONE }),
		);
	});

	/*
	 * Assigning `process.env.TZ` inside a Vitest worker thread does not change the worker's time zone, so the
	 * non-UTC case runs the real module in a child Node process (native type stripping) started with `TZ` set
	 */
	it("formats in the local time zone, not in UTC", () => {
		const SCRIPT = [
			`const { formatEventTime } = await import(${JSON.stringify(EVENT_LOG_MODULE_PATH)});`,
			`const DATE = new Date(${FIXED_INSTANT.getTime()});`,
			"console.log(JSON.stringify({",
			"  offset: DATE.getTimezoneOffset(),",
			"  result: formatEventTime(DATE),",
			`  local: DATE.toLocaleTimeString(undefined, { timeZone: ${JSON.stringify(NON_UTC_TIME_ZONE)} }),`,
			'  utc: DATE.toLocaleTimeString(undefined, { timeZone: "UTC" }),',
			"}));",
		].join("\n");

		const OUTPUT = execFileSync(process.execPath, ["--input-type=module", "--eval", SCRIPT], {
			encoding: "utf8",
			env: { ...process.env, TZ: NON_UTC_TIME_ZONE },
		});

		const CHILD = JSON.parse(OUTPUT) as { local: string; offset: number; result: string; utc: string };

		// Guard: the child really runs in the non-UTC zone, or the assertions below prove nothing
		expect(CHILD.offset).toBe(KATHMANDU_OFFSET_IN_MINUTES);
		expect(CHILD.result).toBe(CHILD.local);
		expect(CHILD.result).not.toBe(CHILD.utc);
		expect(CHILD.result).toMatch(/\b(18|6):19:56\b/);
	});
});
