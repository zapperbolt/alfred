// Your life, in order: goals set and reached, milestones, trips and big days,
// people, wins, memories, decisions and lessons. Built from what is stored.
// Stored timestamps are UTC; each is placed on the owner's own day in `tz`.
import { localDateOf } from '$lib/time';
import { parseJson } from './db';
import type { Milestone } from './records/goals';

export type TimelineItem = { date: string; kind: string; title: string; href: string };

/** The first sentence (or line) of a page, cut at a word near 80 characters. */
export function excerpt(text: string, max = 80): string {
	const first = text.trim().split('\n')[0].trim();
	const sentence = first.match(/^.*?[.!?](?=\s|$)/)?.[0] ?? first;
	if (sentence.length <= max) return sentence;
	const cut = sentence.slice(0, max);
	const at = cut.lastIndexOf(' ');
	return `${(at > 20 ? cut.slice(0, at) : cut).replace(/[\s,;:–-]+$/, '')}…`;
}

export async function timeline(db: D1Database, today: string, tz = 'UTC'): Promise<{ month: string; items: TimelineItem[] }[]> {
	const day = (iso: string) => localDateOf(iso, tz);
	const [goals, events, people, wins, notes] = await Promise.all([
		db.prepare('SELECT id, title, created_at, done_at, milestones FROM goals').all<{ id: string; title: string; created_at: string; done_at: string | null; milestones: string }>(),
		db
			.prepare("SELECT id, title, date, kind FROM events WHERE yearly = 0 AND kind IN ('trip', 'exam', 'event', 'deadline') AND date <= ?")
			.bind(today)
			.all<{ id: string; title: string; date: string; kind: string }>(),
		db.prepare('SELECT id, name, created_at FROM people').all<{ id: string; name: string; created_at: string }>(),
		db.prepare("SELECT id, date, body FROM journal WHERE type = 'win' AND quick = 0 AND date <= ?").bind(today).all<{ id: string; date: string; body: string }>(),
		db
			.prepare("SELECT id, title, type, created_at FROM notes WHERE type IN ('memory', 'insight', 'decision') OR (type IN ('bucket', 'learning') AND status = 'done')")
			.all<{ id: string; title: string; type: string; created_at: string }>()
	]);
	const items: TimelineItem[] = [];
	for (const g of goals.results) {
		items.push({ date: day(g.created_at), kind: 'goal_set', title: g.title, href: `/goals/${g.id}` });
		if (g.done_at) items.push({ date: day(g.done_at), kind: 'goal_done', title: g.title, href: `/goals/${g.id}` });
		for (const m of parseJson<Milestone[]>(g.milestones, [])) if (m.done_at) items.push({ date: day(m.done_at), kind: 'milestone', title: m.text, href: `/goals/${g.id}` });
	}
	for (const e of events.results) items.push({ date: e.date, kind: e.kind, title: e.title, href: `/calendar?month=${e.date.slice(0, 7)}&day=${e.date}` });
	for (const p of people.results) items.push({ date: day(p.created_at), kind: 'person', title: p.name, href: `/people/${p.id}` });
	for (const w of wins.results) items.push({ date: w.date, kind: 'win', title: excerpt(w.body), href: `/journal/${w.id}` });
	for (const n of notes.results) items.push({ date: day(n.created_at), kind: n.type, title: n.title, href: `/notes?open=${n.id}` });

	const months = new Map<string, TimelineItem[]>();
	for (const it of items.filter((i) => i.date <= today).sort((a, b) => b.date.localeCompare(a.date))) {
		const m = it.date.slice(0, 7);
		const list = months.get(m);
		if (list) list.push(it);
		else months.set(m, [it]);
	}
	return [...months].map(([month, list]) => ({ month, items: list }));
}
