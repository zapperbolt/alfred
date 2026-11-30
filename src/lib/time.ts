// Dates in the owner's timezone. "Today" always means today where the owner is,
// never UTC. Date arithmetic runs on UTC-noon Dates so DST shifts cannot move a day.

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function parts(tz: string, now: Date): Record<string, string> {
	const out: Record<string, string> = {};
	const fmt = new Intl.DateTimeFormat('en-CA', {
		timeZone: tz,
		year: 'numeric',
		month: '2-digit',
		day: '2-digit',
		hour: '2-digit',
		minute: '2-digit',
		hourCycle: 'h23'
	});
	for (const p of fmt.formatToParts(now)) out[p.type] = p.value;
	return out;
}

/** Today's date (YYYY-MM-DD) in `tz`. */
export function todayIn(tz: string, now: Date = new Date()): string {
	const p = parts(tz, now);
	return `${p.year}-${p.month}-${p.day}`;
}

/** The hour (0–23) in `tz`. */
export function localHour(tz: string, now: Date = new Date()): number {
	return Number(parts(tz, now).hour);
}

/** The minute (0–59) in `tz`. */
export function localMinute(tz: string, now: Date = new Date()): number {
	return Number(parts(tz, now).minute);
}

function noon(date: string): Date {
	return new Date(`${date}T12:00:00Z`);
}

/** Day of the week in `tz`, 0 = Sunday. */
export function localWeekday(tz: string, now: Date = new Date()): number {
	return noon(todayIn(tz, now)).getUTCDay();
}

/** True only for a real calendar date written as YYYY-MM-DD. */
export function isIsoDate(s: unknown): s is string {
	if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
	const d = noon(s);
	return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

export function addDays(date: string, n: number): string {
	const d = noon(date);
	d.setUTCDate(d.getUTCDate() + n);
	return d.toISOString().slice(0, 10);
}

/** The Monday of the week containing `date`. */
export function weekStart(date: string): string {
	const dow = noon(date).getUTCDay();
	return addDays(date, dow === 0 ? -6 : 1 - dow);
}

/** Whole days from `a` to `b` (positive when b is later). */
export function daysBetween(a: string, b: string): number {
	return Math.round((noon(b).getTime() - noon(a).getTime()) / 86_400_000);
}

/** Minutes `tz` is ahead of UTC at `at`. */
function offsetMinutes(tz: string, at: Date): number {
	const p = parts(tz, at);
	const asUtc = Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), Number(p.hour), Number(p.minute));
	return Math.round((asUtc - Math.floor(at.getTime() / 60_000) * 60_000) / 60_000);
}

/** The UTC instant (ISO) at which local `date` begins in `tz`: for comparing with stored UTC timestamps. */
export function startOfDayUtc(date: string, tz: string): string {
	const midnight = new Date(`${date}T00:00:00Z`).getTime();
	let t = midnight - offsetMinutes(tz, new Date(midnight)) * 60_000;
	// Once more with the offset in force at that instant (a DST change near midnight).
	t = midnight - offsetMinutes(tz, new Date(t)) * 60_000;
	// A day that starts inside a skipped hour begins at the first moment that is on that date.
	if (todayIn(tz, new Date(t)) < date) t += 3_600_000;
	return new Date(t).toISOString();
}

/** The local date (YYYY-MM-DD) in `tz` of a stored UTC timestamp. */
export function localDateOf(iso: string, tz: string): string {
	const d = new Date(iso);
	return Number.isNaN(d.getTime()) ? iso.slice(0, 10) : todayIn(tz, d);
}

/** e.g. "Monday 2026-11-30 09:15", for AI prompts. */
export function nowLocalLabel(tz: string, now: Date = new Date()): string {
	const p = parts(tz, now);
	const date = `${p.year}-${p.month}-${p.day}`;
	return `${WEEKDAYS[noon(date).getUTCDay()]} ${date} ${p.hour}:${p.minute}`;
}

export function weekdayName(date: string): string {
	return WEEKDAYS[noon(date).getUTCDay()];
}
