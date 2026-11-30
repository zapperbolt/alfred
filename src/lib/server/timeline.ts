// Your life, in order: goals set and reached, milestones, trips and big days,
// people, wins, memories, decisions and lessons. Built from what is stored.
import { parseJson } from './db';
import type { Milestone } from './records/goals';

export type TimelineItem = { date: string; kind: string; title: string; href: string };

export async function timeline(db: D1Database, today: string): Promise<{ month: string; items: TimelineItem[] }[]> {
	const items: TimelineItem[] = [];
	const goals = (await db.prepare('SELECT id, title, created_at, done_at, milestones, status FROM goals').all<{ id: string; title: string; created_at: string; done_at: string | null; milestones: string; status: string }>()).results;
	for (const g of goals) {
		items.push({ date: g.created_at.slice(0, 10), kind: 'goal_set', title: g.title, href: `/goals/${g.id}` });
		if (g.done_at) items.push({ date: g.done_at.slice(0, 10), kind: 'goal_done', title: g.title, href: `/goals/${g.id}` });
		for (const m of parseJson<Milestone[]>(g.milestones, [])) if (m.done_at) items.push({ date: m.done_at.slice(0, 10), kind: 'milestone', title: m.text, href: `/goals/${g.id}` });
	}
	const events = (await db.prepare("SELECT id, title, date, kind FROM events WHERE yearly = 0 AND kind IN ('trip', 'exam', 'event', 'deadline') AND date <= ?").bind(today).all<{ id: string; title: string; date: string; kind: string }>()).results;
	for (const e of events) items.push({ date: e.date, kind: e.kind, title: e.title, href: '/calendar' });
	const people = (await db.prepare('SELECT id, name, created_at FROM people').all<{ id: string; name: string; created_at: string }>()).results;
	for (const p of people) items.push({ date: p.created_at.slice(0, 10), kind: 'person', title: p.name, href: `/people/${p.id}` });
	const wins = (await db.prepare("SELECT id, date, title FROM journal WHERE type = 'win' AND quick = 0").all<{ id: string; date: string; title: string }>()).results;
	for (const w of wins) items.push({ date: w.date, kind: 'win', title: w.title, href: `/journal/${w.id}` });
	const notes = (
		await db
			.prepare("SELECT id, title, type, created_at, status FROM notes WHERE type IN ('memory', 'insight', 'decision') OR (type IN ('bucket', 'learning') AND status = 'done')")
			.all<{ id: string; title: string; type: string; created_at: string }>()
	).results;
	for (const n of notes) items.push({ date: n.created_at.slice(0, 10), kind: n.type, title: n.title, href: `/notes?open=${n.id}` });

	const months = new Map<string, TimelineItem[]>();
	for (const it of items.filter((i) => i.date <= today).sort((a, b) => b.date.localeCompare(a.date))) {
		const m = it.date.slice(0, 7);
		months.set(m, [...(months.get(m) ?? []), it]);
	}
	return [...months].map(([month, list]) => ({ month, items: list }));
}
