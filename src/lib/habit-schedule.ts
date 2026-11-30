// How often a habit is meant to happen, and how consistent it has been.
// Consistency is a share of the last four weeks, never a run of days: one slip
// never wipes out a number (senate D13, kept in the second build).
import { addDays, weekStart } from './time';

export type Schedule = 'daily' | 'days' | 'weekly';
export type Scheduled = { schedule: Schedule; days: number[]; target_per_week: number };

const DAY_WORDS: [RegExp, number][] = [
	[/\bsun(day)?s?\b/, 0],
	[/\bmon(day)?s?\b/, 1],
	[/\btue(s(day)?)?s?\b/, 2],
	[/\bwed(nesday)?s?\b/, 3],
	[/\bthu(r(s(day)?)?)?s?\b/, 4],
	[/\bfri(day)?s?\b/, 5],
	[/\bsat(urday)?s?\b/, 6]
];
const NUMBERS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7 };

/** A cadence as said ("every morning", "Mon Wed Fri", "3x a week") → a schedule. */
export function parseSchedule(freq: string | null): { schedule: Schedule; days: number[]; per_week: number } {
	const daily = { schedule: 'daily' as const, days: [], per_week: 7 };
	if (!freq) return daily;
	const f = freq.toLowerCase();
	if (/weekdays?\b/.test(f)) return { schedule: 'days', days: [1, 2, 3, 4, 5], per_week: 5 };
	if (/weekends?\b/.test(f)) return { schedule: 'days', days: [0, 6], per_week: 2 };
	const named = DAY_WORDS.filter(([re]) => re.test(f)).map(([, d]) => d);
	if (named.length && named.length < 7) return { schedule: 'days', days: named, per_week: named.length };
	if (/daily|every ?day|each day|every (morning|night|evening)|each (morning|night|evening)/.test(f)) return daily;
	const word = f.match(/\b(one|two|three|four|five|six|seven)\s*(x|times?|days?)\b/);
	const num = f.match(/(\d+)\s*(x|times?|days?)/);
	const n = word ? NUMBERS[word[1]] : num ? Math.min(7, Math.max(1, Number(num[1]))) : /twice/.test(f) ? 2 : /once|weekly|a week|per week/.test(f) ? 1 : 7;
	return n === 7 ? daily : { schedule: 'weekly', days: [], per_week: n };
}

const weekday = (date: string) => new Date(`${date}T12:00:00Z`).getUTCDay();

/** Is the habit asked of you on `date`? `weekDone` is this week's count so far. */
export function dueOn(h: Scheduled, date: string, weekDone: number): boolean {
	if (h.schedule === 'daily') return true;
	if (h.schedule === 'days') return h.days.includes(weekday(date));
	return weekDone < h.target_per_week;
}

const scheduledOn = (h: Scheduled, date: string) => h.schedule === 'daily' || (h.schedule === 'days' && h.days.includes(weekday(date)));

/** Percent of the last 28 scheduled days done (null until there are 3 to judge). Today counts only once done. */
export function consistency(h: Scheduled & { created_at: string }, logs: Set<string>, today: string): number | null {
	const began = h.created_at.slice(0, 10);
	if (h.schedule === 'weekly') {
		let met = 0;
		let weeks = 0;
		for (let w = addDays(weekStart(today), -28); w < weekStart(today); w = addDays(w, 7)) {
			if (addDays(w, 6) < began) continue;
			let n = 0;
			for (let i = 0; i < 7; i++) if (logs.has(addDays(w, i))) n++;
			met += Math.min(n, h.target_per_week);
			weeks++;
		}
		return weeks ? Math.round((met / (weeks * h.target_per_week)) * 100) : null;
	}
	const end = logs.has(today) ? today : addDays(today, -1);
	let scheduled = 0;
	let done = 0;
	for (let i = 0; i < 28; i++) {
		const d = addDays(end, -i);
		if (d < began) break;
		if (!scheduledOn(h, d)) continue;
		scheduled++;
		if (logs.has(d)) done++;
	}
	return scheduled >= 3 ? Math.round((done / scheduled) * 100) : null;
}

/** Done today after missing two or more scheduled days: worth a quiet "back on it". */
export function backOnIt(h: Scheduled, logs: Set<string>, today: string): boolean {
	if (!logs.has(today) || h.schedule === 'weekly') return false;
	let missed = 0;
	for (let i = 1; i <= 60; i++) {
		const d = addDays(today, -i);
		if (!scheduledOn(h, d)) continue;
		if (logs.has(d)) return missed >= 2;
		missed++;
	}
	return false;
}
