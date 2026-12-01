// Momentum, worked out by code (owner, 2026-12-01: "I need to gain momentum and
// focus from doing this"). Everything here only ever goes up or compares weeks:
// days you showed up are counted all time and never taken away, and a day that
// isn't over yet never counts against you.
import { parseJson } from './db';
import { addDays, todayIn, weekStart } from '$lib/time';

type HabitRow = { id: string; schedule: string; days: string; target_per_week: number; created_at: string };

const weekday = (date: string) => new Date(`${date}T12:00:00Z`).getUTCDay();
const pct = (done: number, asked: number) => (asked ? Math.round((done / asked) * 100) : null);

export async function momentum(db: D1Database, today: string, tz: string) {
	const thisWeek = weekStart(today);
	const from = addDays(thisWeek, -21);
	const monthStart = `${today.slice(0, 8)}01`;
	const [journalDays, logDays, doneTasks, habitRes, logRes, promiseRes, monthRes] = await Promise.all([
		db.prepare("SELECT DISTINCT date FROM journal WHERE type != 'intention' AND date <= ?").bind(today).all<{ date: string }>(),
		db.prepare('SELECT DISTINCT date FROM habit_log WHERE date <= ?').bind(today).all<{ date: string }>(),
		db.prepare("SELECT completed_at FROM tasks WHERE status = 'done' AND completed_at IS NOT NULL").all<{ completed_at: string }>(),
		db.prepare('SELECT id, schedule, days, target_per_week, created_at FROM habits WHERE active = 1').all<HabitRow>(),
		db.prepare('SELECT habit_id, date FROM habit_log WHERE date >= ? AND date <= ?').bind(from, today).all<{ habit_id: string; date: string }>(),
		db.prepare("SELECT tags FROM journal WHERE type = 'intention' AND date > ? AND date <= ?").bind(addDays(today, -14), today).all<{ tags: string }>(),
		db
			.prepare('SELECT l.date, COUNT(DISTINCT l.habit_id) AS n FROM habit_log l JOIN habits h ON h.id = l.habit_id WHERE h.active = 1 AND l.date >= ? AND l.date <= ? GROUP BY l.date')
			.bind(monthStart, today)
			.all<{ date: string; n: number }>()
	]);

	const shown = new Set<string>([...journalDays.results.map((r) => r.date), ...logDays.results.map((r) => r.date)]);
	for (const t of doneTasks.results) {
		const d = todayIn(tz, new Date(t.completed_at));
		if (d <= today) shown.add(d);
	}

	const week = Array.from({ length: 7 }, (_, i) => {
		const date = addDays(thisWeek, i);
		return { date, shown: shown.has(date), today: date === today, future: date > today };
	});

	// Habits: a share of what was asked each week. This week runs to yesterday,
	// or to today once something is ticked today.
	const logged = new Set(logRes.results.map((l) => `${l.habit_id}|${l.date}`));
	const weeks = Array.from({ length: 4 }, (_, i) => {
		const start = addDays(from, i * 7);
		const current = start === thisWeek;
		let asked = 0;
		let done = 0;
		for (const h of habitRes.results) {
			const began = h.created_at.slice(0, 10);
			const end = current ? (logged.has(`${h.id}|${today}`) ? today : addDays(today, -1)) : addDays(start, 6);
			if (h.schedule === 'weekly') {
				let n = 0;
				for (let d = start; d <= addDays(start, 6) && d <= today; d = addDays(d, 1)) if (logged.has(`${h.id}|${d}`)) n++;
				if (addDays(start, 6) < began) continue;
				// A week still running only counts what's been done.
				const target = current ? Math.min(n, h.target_per_week) : h.target_per_week;
				asked += target;
				done += Math.min(n, target);
				continue;
			}
			const setDays = h.schedule === 'days' ? parseJson<number[]>(h.days, []) : null;
			for (let d = start; d <= end; d = addDays(d, 1)) {
				if (d < began || (setDays && !setDays.includes(weekday(d)))) continue;
				asked++;
				if (logged.has(`${h.id}|${d}`)) done++;
			}
		}
		return { start, pct: pct(done, asked) };
	});

	// This month, one point per day so far: how many habits you did.
	const perDay = new Map(monthRes.results.map((r) => [r.date, r.n]));
	const [y, mo] = today.split('-').map(Number);
	const points: { date: string; done: number }[] = [];
	for (let d = monthStart; d <= today; d = addDays(d, 1)) points.push({ date: d, done: perDay.get(d) ?? 0 });
	const month = { days: new Date(Date.UTC(y, mo, 0)).getUTCDate(), habits: habitRes.results.length, points };

	const answers = promiseRes.results.map((r) => parseJson<string[]>(r.tags, []).find((t) => t.startsWith('one-thing:'))?.slice(10)).filter(Boolean);

	return {
		shownUp: shown.size,
		week,
		habits: { thisWeek: weeks[3].pct, lastWeek: weeks[2].pct },
		month,
		promises: { kept: answers.filter((a) => a === 'yes').length, partly: answers.filter((a) => a === 'partly').length, answered: answers.length }
	};
}

export type Momentum = Awaited<ReturnType<typeof momentum>>;
