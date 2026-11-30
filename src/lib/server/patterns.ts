// Patterns in your own data, worked out by code: how you feel on days you do a
// habit versus days you don't, what sleep (or any number) does to your mood,
// which habits travel together, and what keeps coming up. No AI.
import { addDays } from '$lib/time';
import { parseJson } from './db';

const MIN_DAYS = 5;
const round1 = (n: number) => Math.round(n * 10) / 10;
const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

export async function patterns(db: D1Database, today: string) {
	const since = addDays(today, -90);
	const moodRows = (await db.prepare('SELECT date, AVG(mood) AS mood FROM journal WHERE mood IS NOT NULL AND date >= ? GROUP BY date').bind(since).all<{ date: string; mood: number }>()).results;
	const moodBy = new Map(moodRows.map((r) => [r.date, r.mood]));
	const habits = (await db.prepare('SELECT id, name, schedule, unit, target_value, created_at FROM habits WHERE active = 1').all<{ id: string; name: string; schedule: string; unit: string | null; target_value: number | null; created_at: string }>()).results;
	const logs = (await db.prepare('SELECT habit_id, date, value FROM habit_log WHERE date >= ?').bind(since).all<{ habit_id: string; date: string; value: number | null }>()).results;

	const mood: { habit: string; withMood: number; withoutMood: number; days: number }[] = [];
	const measured: { habit: string; unit: string; threshold: number; aboveMood: number; belowMood: number; days: number }[] = [];
	for (const h of habits) {
		const mine = logs.filter((l) => l.habit_id === h.id);
		const began = h.created_at.slice(0, 10);
		if (h.unit) {
			const withValue = mine.filter((l) => l.value !== null && moodBy.has(l.date));
			const values = withValue.map((l) => l.value!).sort((a, b) => a - b);
			const threshold = h.target_value ?? values[Math.floor(values.length / 2)];
			const above = withValue.filter((l) => l.value! >= threshold).map((l) => moodBy.get(l.date)!);
			const below = withValue.filter((l) => l.value! < threshold).map((l) => moodBy.get(l.date)!);
			if (above.length >= MIN_DAYS && below.length >= MIN_DAYS)
				measured.push({ habit: h.name, unit: h.unit, threshold, aboveMood: round1(avg(above)), belowMood: round1(avg(below)), days: withValue.length });
			continue;
		}
		const done = new Set(mine.map((l) => l.date));
		const days = [...moodBy.keys()].filter((d) => d >= began && (h.schedule !== 'days' || true));
		const yes = days.filter((d) => done.has(d)).map((d) => moodBy.get(d)!);
		const no = days.filter((d) => !done.has(d)).map((d) => moodBy.get(d)!);
		if (yes.length >= MIN_DAYS && no.length >= MIN_DAYS) mood.push({ habit: h.name, withMood: round1(avg(yes)), withoutMood: round1(avg(no)), days: days.length });
	}
	mood.sort((a, b) => Math.abs(b.withMood - b.withoutMood) - Math.abs(a.withMood - a.withoutMood));

	// Habits that travel together: how often B happens on days A does, versus days A doesn't.
	const together: { a: string; b: string; withA: number; withoutA: number }[] = [];
	const daily = habits.filter((h) => h.schedule === 'daily' && !h.unit);
	for (const a of daily)
		for (const b of daily) {
			if (a.id === b.id) continue;
			const start = [a.created_at, b.created_at, `${since}T`].sort().at(-1)!.slice(0, 10);
			const aDone = new Set(logs.filter((l) => l.habit_id === a.id).map((l) => l.date));
			const bDone = new Set(logs.filter((l) => l.habit_id === b.id).map((l) => l.date));
			const all: string[] = [];
			for (let d = start; d < today; d = addDays(d, 1)) all.push(d);
			const onA = all.filter((d) => aDone.has(d));
			const offA = all.filter((d) => !aDone.has(d));
			if (onA.length < MIN_DAYS || offA.length < MIN_DAYS) continue;
			const withA = Math.round((onA.filter((d) => bDone.has(d)).length / onA.length) * 100);
			const withoutA = Math.round((offA.filter((d) => bDone.has(d)).length / offA.length) * 100);
			if (Math.abs(withA - withoutA) >= 25) together.push({ a: a.name, b: b.name, withA, withoutA });
		}

	// What keeps coming up in the last 30 days.
	const pages = (await db.prepare('SELECT type, tags FROM journal WHERE quick = 0 AND date >= ?').bind(addDays(today, -30)).all<{ type: string; tags: string }>()).results;
	const counts = new Map<string, { count: number; struggles: number }>();
	for (const p of pages)
		for (const t of parseJson<string[]>(p.tags, [])) {
			if (t === 'checkin' || t.startsWith('one-thing')) continue;
			const c = counts.get(t) ?? { count: 0, struggles: 0 };
			c.count++;
			if (p.type === 'struggle') c.struggles++;
			counts.set(t, c);
		}
	const themes = [...counts]
		.filter(([, c]) => c.count >= 3)
		.map(([tag, c]) => ({ tag, ...c }))
		.sort((a, b) => b.count - a.count)
		.slice(0, 8);

	return { mood, measured, together: together.slice(0, 6), themes, moodDays: moodBy.size };
}
