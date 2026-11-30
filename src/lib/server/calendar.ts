// One month at a glance: events (with birthdays), tasks due, and journal pages.
import { addDays } from '$lib/time';
import { eventsBetween, type Occurrence } from './records/events';
import { InvalidInput } from './records/util';

export type CalendarDay = {
	events: Occurrence[];
	tasks: { id: string; title: string; status: string }[];
	pages: { id: string; type: string; mood: number | null; tags: string }[];
};

export async function monthData(db: D1Database, month: string) {
	if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new InvalidInput('bad month');
	const from = `${month}-01`;
	const to = addDays(`${month === `${month.slice(0, 4)}-12` ? Number(month.slice(0, 4)) + 1 : month.slice(0, 4)}-${String((Number(month.slice(5)) % 12) + 1).padStart(2, '0')}-01`, -1);
	const days: Record<string, CalendarDay> = {};
	const day = (d: string) => (days[d] ??= { events: [], tasks: [], pages: [] });
	for (const e of await eventsBetween(db, from, to)) day(e.date).events.push(e);
	const tasks = (await db.prepare('SELECT id, title, status, due_date FROM tasks WHERE due_date BETWEEN ? AND ? ORDER BY status, created_at').bind(from, to).all<{ id: string; title: string; status: string; due_date: string }>()).results;
	for (const t of tasks) day(t.due_date).tasks.push({ id: t.id, title: t.title, status: t.status });
	const pages = (
		await db
			.prepare('SELECT id, date, type, mood, tags FROM journal WHERE quick = 0 AND date BETWEEN ? AND ? ORDER BY created_at')
			.bind(from, to)
			.all<{ id: string; date: string; type: string; mood: number | null; tags: string }>()
	).results;
	for (const p of pages) day(p.date).pages.push({ id: p.id, type: p.type, mood: p.mood, tags: p.tags });
	return { month, from, to, days };
}
