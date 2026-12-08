/** A component event as the playground logs it. */
interface LoggedEvent {
	/** Event detail as text (`""` when there is none). */
	detail: string;
	/** Event name. */
	name: string;
}

/** One entry of the playground event log. */
interface EventLogEntry extends LoggedEvent {
	/** Identifier, unique among the entries of a log. */
	id: number;
	/** Time the event was logged, in the visitor's local time and locale format. */
	time: string;
}

const MAX_EVENT_LOG_ENTRIES = 256;

/**
 * Formats the time of an event in the visitor's local time zone and browser locale.
 * @param date - Moment the event happened.
 * @returns The local time as text.
 */
function formatEventTime(date: Date): string {
	return date.toLocaleTimeString();
}

/**
 * Prepends an event to the log, newest first, keeping the newest `MAX_EVENT_LOG_ENTRIES` entries.
 * @param eventLog - Current log, newest entry first.
 * @param event - Event to log.
 * @param date - Moment the event happened.
 * @returns A new log; the new entry's id is one more than the newest entry's id, or `0` in an empty log.
 */
function prependEventLogEntry(eventLog: readonly EventLogEntry[], event: LoggedEvent, date: Date): EventLogEntry[] {
	const ID = (eventLog[0]?.id ?? -1) + 1;

	const ENTRY: EventLogEntry = { detail: event.detail, id: ID, name: event.name, time: formatEventTime(date) };

	return [ENTRY, ...eventLog].slice(0, MAX_EVENT_LOG_ENTRIES);
}

export type { EventLogEntry, LoggedEvent };

export { formatEventTime, MAX_EVENT_LOG_ENTRIES, prependEventLogEntry };
