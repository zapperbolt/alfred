// The daily ritual and the gentle follow-ups (senate D14, D15, D17, D18).
// None of this uses AI: it is the owner's words and simple counts.
import { checkinBlocks } from '$lib/checkin-questions';
import { weekQuestionFor } from '$lib/prompts';
import { addDays, localWeekday, startOfDayUtc, todayIn, weekStart } from '$lib/time';
import { mechanicalClean, titleFrom } from './clean';
import { newId, nowIso, parseJson } from './db';
import { MAX_OPEN_HOLDS, openHolds } from './file';
import { InvalidInput } from './records/util';
import type { JournalRow } from './captures';
import { updateJournalFields } from './records/journal';
import type { Task } from './records/tasks';
import { indexStmt } from './search';

export async function intentionFor(db: D1Database, date: string): Promise<JournalRow | null> {
	return db.prepare("SELECT * FROM journal WHERE type = 'intention' AND date = ? ORDER BY created_at DESC").bind(date).first<JournalRow>();
}

/** "One thing today", saved as the owner wrote it. */
export async function saveIntention(db: D1Database, text: string, tz: string, now: Date = new Date(), forDate?: string): Promise<JournalRow> {
	const body = mechanicalClean(text.trim().slice(0, 500));
	if (!body) throw new Error('Empty intention');
	const id = newId();
	const date = forDate ?? todayIn(tz, now);
	const title = titleFrom(text) || 'One thing';
	await db.batch([
		db.prepare("INSERT INTO journal (id, date, title, body, type, created_at) VALUES (?, ?, ?, ?, 'intention', ?)").bind(id, date, title, body, nowIso(now)),
		...indexStmt(db, 'journal', id, title, body, date)
	]);
	return (await db.prepare('SELECT * FROM journal WHERE id = ?').bind(id).first<JournalRow>())!;
}

/** "One good thing" from the evening page: a small page of its own, type gratitude. */
export async function saveGoodThing(db: D1Database, text: string, tz: string, now: Date = new Date()): Promise<JournalRow> {
	const body = mechanicalClean(text.trim().slice(0, 500));
	if (!body) throw new Error('Empty');
	const id = newId();
	const date = todayIn(tz, now);
	const title = titleFrom(text) || 'One good thing';
	await db.batch([
		db.prepare("INSERT INTO journal (id, date, title, body, type, created_at) VALUES (?, ?, ?, ?, 'gratitude', ?)").bind(id, date, title, body, nowIso(now)),
		...indexStmt(db, 'journal', id, title, body, date)
	]);
	return (await db.prepare('SELECT * FROM journal WHERE id = ?').bind(id).first<JournalRow>())!;
}

/** The newest page written today, which an evening mood tap belongs to. */
export async function latestPageToday(db: D1Database, date: string): Promise<JournalRow | null> {
	return db.prepare("SELECT * FROM journal WHERE date = ? AND quick = 0 AND type != 'intention' ORDER BY created_at DESC").bind(date).first<JournalRow>();
}

export type OneThing = 'yes' | 'partly' | 'not_today';

export async function answerOneThing(db: D1Database, date: string, answer: OneThing): Promise<void> {
	const i = await intentionFor(db, date);
	if (!i) return;
	const tags = parseJson<string[]>(i.tags, []).filter((t) => !t.startsWith('one-thing:'));
	await updateJournalFields(db, i.id, { tags: [...tags, `one-thing:${answer}`] });
}

export async function setMood(db: D1Database, journalId: string, mood: number): Promise<void> {
	await updateJournalFields(db, journalId, { mood });
}

/**
 * The one held task to ask about today, if any (D15). A held task is asked once:
 * on its due date (or a day after it was held, with no date). The ask stays for
 * the rest of that day; the nightly job lets an unanswered one go quietly.
 */
export async function nextFollowUp(db: D1Database, today: string, now: Date = new Date()): Promise<Task | null> {
	const asked = await db
		.prepare("SELECT * FROM tasks WHERE hold = 1 AND follow_up = 'asked' AND status != 'done' ORDER BY follow_up_at LIMIT 1")
		.first<Task>();
	if (asked) return asked;
	const next = await db
		.prepare(
			// A weekly commitment is asked about on the last day of its week (coach senate D14).
			"SELECT * FROM tasks WHERE hold = 1 AND follow_up IS NULL AND status != 'done' AND (due_date <= ? OR (due_date IS NULL AND week_of IS NULL AND substr(created_at, 1, 10) < ?) OR (week_of IS NOT NULL AND date(week_of, '+6 days') = ?)) ORDER BY due_date, created_at LIMIT 1"
		)
		.bind(today, today, today)
		.first<Task>();
	if (!next) return null;
	await db.prepare("UPDATE tasks SET follow_up = 'asked', follow_up_at = ? WHERE id = ?").bind(nowIso(now), next.id).run();
	return { ...next, follow_up: 'asked', follow_up_at: nowIso(now) };
}

/** Done / still on / let go. "Let go" is a good answer, not a failure. */
export async function answerFollowUp(db: D1Database, taskId: string, answer: 'done' | 'still_on' | 'let_go', now: Date = new Date()): Promise<void> {
	const at = nowIso(now);
	if (answer === 'done') {
		await db.prepare("UPDATE tasks SET follow_up = 'done', follow_up_at = ?, status = 'done', completed_at = COALESCE(completed_at, ?) WHERE id = ?").bind(at, at, taskId).run();
	} else if (answer === 'let_go') {
		await db.prepare("UPDATE tasks SET follow_up = 'let_go', follow_up_at = ?, hold = 0 WHERE id = ?").bind(at, taskId).run();
	} else {
		await db.prepare("UPDATE tasks SET follow_up = 'still_on', follow_up_at = ? WHERE id = ?").bind(at, taskId).run();
	}
}

export type FreshUndo = { id: string; due_date: string }[];

/** "Start fresh" after time away (D17): overdue tasks lose their dates. */
export async function startFresh(db: D1Database, today: string): Promise<FreshUndo> {
	const overdue = (await db.prepare("SELECT id, due_date FROM tasks WHERE status != 'done' AND due_date < ?").bind(today).all<{ id: string; due_date: string }>()).results;
	if (overdue.length) await db.batch(overdue.map((t) => db.prepare('UPDATE tasks SET due_date = NULL WHERE id = ?').bind(t.id)));
	return overdue;
}

export async function undoStartFresh(db: D1Database, undo: FreshUndo): Promise<void> {
	if (undo.length) await db.batch(undo.map((t) => db.prepare('UPDATE tasks SET due_date = ? WHERE id = ? AND due_date IS NULL').bind(t.due_date, t.id)));
}

export type WeekInWords = {
	from: string;
	to: string;
	habits: { name: string; done: number; target: number }[];
	quotes: { text: string; journal_id: string; date: string }[];
	kept: Task[];
	letGo: Task[];
	question: string;
};

/** The week to look back on: this week on Sunday, last week on Monday (and any other day). */
export function reviewWeek(today: string): string {
	const dow = new Date(`${today}T12:00:00Z`).getUTCDay();
	return dow === 0 ? weekStart(today) : addDays(weekStart(today), -7);
}

/** "Your week in your own words" (D18): counts and quotes, no AI. */
export async function weekInWords(db: D1Database, today: string, tz = 'UTC'): Promise<WeekInWords> {
	const from = reviewWeek(today);
	const to = addDays(from, 6);
	const entries = (
		await db
			.prepare("SELECT id, date, body, type FROM journal WHERE date BETWEEN ? AND ? AND quick = 0 AND type != 'intention' ORDER BY date")
			.bind(from, to)
			.all<{ id: string; date: string; body: string; type: string }>()
	).results;
	const sentences = entries.flatMap((e) =>
		checkinBlocks(e.body)
			// Only the owner's words: never the check-in questions Alfred asked.
			.flatMap((b) => b.text.split(/(?<=[.!?])\s+/))
			.map((s) => s.trim())
			.filter((s) => s.split(/\s+/).length >= 4)
			.map((text) => ({ text, journal_id: e.id, date: e.date, rank: (['win', 'struggle'].includes(e.type) ? 1000 : 0) + text.length }))
	);
	const quotes: WeekInWords['quotes'] = [];
	const usedEntries = new Set<string>();
	for (const s of sentences.sort((a, b) => b.rank - a.rank)) {
		if (quotes.length >= 3) break;
		if (usedEntries.has(s.journal_id)) continue;
		usedEntries.add(s.journal_id);
		quotes.push({ text: s.text, journal_id: s.journal_id, date: s.date });
	}
	quotes.sort((a, b) => a.date.localeCompare(b.date));

	// One query for every habit's week, and follow-ups answered inside the owner's own week.
	const [habitRows, done] = await Promise.all([
		db
			.prepare(
				"SELECT h.name, h.target_per_week AS target, (SELECT COUNT(*) FROM habit_log l WHERE l.habit_id = h.id AND l.date BETWEEN ? AND ?) AS done FROM habits h WHERE h.active = 1 ORDER BY h.created_at"
			)
			.bind(from, to)
			.all<{ name: string; target: number; done: number }>(),
		db
			.prepare("SELECT * FROM tasks WHERE follow_up IN ('done', 'let_go') AND follow_up_at >= ? AND follow_up_at < ?")
			.bind(startOfDayUtc(from, tz), startOfDayUtc(addDays(to, 1), tz))
			.all<Task>()
	]).then(([h, t]) => [h.results, t.results] as const);
	return {
		from,
		to,
		habits: habitRows.map((h) => ({ name: h.name, done: h.done, target: h.target })),
		quotes,
		kept: done.filter((t) => t.follow_up === 'done'),
		letGo: done.filter((t) => t.follow_up === 'let_go'),
		question: weekQuestionFor(from)
	};
}

/** Sunday from 18:00 through Tuesday, so a missed Sunday is never lost (coach senate D15). */
export function isWeekReviewTime(tz: string, now: Date, hour: number): boolean {
	// Before 04:00 still belongs to the evening before, as on Today (delta pass).
	const late = hour < 4;
	const dow = (localWeekday(tz, now) + (late ? 6 : 0)) % 7;
	return (dow === 0 && (late || hour >= 18)) || dow === 1 || dow === 2;
}

export { openHolds } from './file';

/** The week a commitment made today belongs to: Sunday looks ahead, Monday and Tuesday mean this week. */
export const commitmentWeek = (today: string) => (new Date(`${today}T12:00:00Z`).getUTCDay() === 0 ? addDays(weekStart(today), 7) : weekStart(today));

/**
 * The weekly session's last step (coach senate D14): up to three held tasks for
 * the week, each with an optional if–then in the owner's words. No due date, so
 * a lapse never becomes an overdue task; the shared cap of three still holds.
 */
export async function holdForWeek(db: D1Database, items: { title: string; if_then?: string | null }[], today: string, now: Date = new Date()): Promise<{ id: string; title: string }[]> {
	const clean = items
		.map((i) => ({ title: mechanicalClean(String(i.title ?? '')).replace(/\.$/, '').slice(0, 200), if_then: i.if_then ? String(i.if_then).trim().slice(0, 300) || null : null }))
		.filter((i) => i.title);
	if (!clean.length) return [];
	if ((await openHolds(db)) + clean.length > MAX_OPEN_HOLDS) throw new InvalidInput('You can hold at most three at once. Let one go first.');
	const week = commitmentWeek(today);
	const made = clean.map((i) => ({ id: newId(), ...i }));
	await db.batch(
		made.map((m) =>
			db
				.prepare("INSERT INTO tasks (id, title, details, status, hold, week_of, if_then, created_at) VALUES (?, ?, '', 'todo', 1, ?, ?, ?)")
				.bind(m.id, m.title, week, m.if_then, nowIso(now))
		)
	);
	return made.map((m) => ({ id: m.id, title: m.title }));
}

/** What's held right now, for Today's quiet "Holding" line and the weekly step. */
export async function heldNow(db: D1Database): Promise<{ id: string; title: string; if_then: string | null }[]> {
	return (
		await db
			.prepare("SELECT id, title, if_then FROM tasks WHERE hold = 1 AND status != 'done' AND (follow_up IS NULL OR follow_up IN ('asked', 'still_on')) ORDER BY created_at LIMIT 3")
			.all<{ id: string; title: string; if_then: string | null }>()
	).results;
}

/** Who you're becoming (coach senate D13): at most three, in your words. */
export async function becoming(db: D1Database): Promise<{ id: string; identity: string }[]> {
	return (
		await db
			.prepare("SELECT id, identity FROM goals WHERE status = 'active' AND identity IS NOT NULL AND identity != '' ORDER BY created_at LIMIT 3")
			.all<{ id: string; identity: string }>()
	).results;
}
