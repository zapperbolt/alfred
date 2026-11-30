// The evening check-in: a few hand-written questions, one at a time, saved as
// one journal page in the owner's own words (owner's decision, 2026-11-30).
import { CHECKIN_QUESTIONS } from '$lib/checkin-questions';
import { addDays, localHour, todayIn } from '$lib/time';
import { createCapture, type JournalRow } from './captures';
import { answerOneThing, saveIntention, setMood, type OneThing } from './rituals';

export type CheckinStatus = 'not_yet' | 'due' | 'done';

/** "Question\nanswer" blocks in question order; blank answers left out. */
export function composeCheckin(answers: Record<string, string>): string {
	return CHECKIN_QUESTIONS.filter((q) => (answers[q.id] ?? '').trim())
		.map((q) => `${q.text}\n${answers[q.id].trim()}`)
		.join('\n\n');
}

/** The evening a moment belongs to: before 04:00 is still the night before. */
export function checkinDate(tz: string, now: Date): string {
	const today = todayIn(tz, now);
	return localHour(tz, now) < 4 ? addDays(today, -1) : today;
}

async function checkinPage(db: D1Database, date: string): Promise<JournalRow | null> {
	return db
		.prepare("SELECT * FROM journal WHERE date = ? AND EXISTS (SELECT 1 FROM json_each(journal.tags) WHERE value = 'checkin') ORDER BY created_at DESC")
		.bind(date)
		.first<JournalRow>();
}

export async function checkinStatus(db: D1Database, tz: string, now: Date = new Date()): Promise<CheckinStatus> {
	const hour = localHour(tz, now);
	if (hour >= 4 && hour < 18) return 'not_yet';
	return (await checkinDone(db, checkinDate(tz, now))) ? 'done' : 'due';
}

/** Whether the evening check-in for `date` has been saved, whatever the hour. */
export async function checkinDone(db: D1Database, date: string): Promise<boolean> {
	return !!((await checkinPage(db, date)) || (await db.prepare('SELECT 1 FROM captures WHERE client_id = ?').bind(`checkin-${date}`).first()));
}

export type CheckinInput = { date: string; answers: Record<string, string>; mood?: number; tomorrow?: string; oneThing?: OneThing };

export async function saveCheckin(db: D1Database, input: CheckinInput, tz: string, now: Date = new Date()): Promise<{ captureId: string | null; created: boolean }> {
	const raw = composeCheckin(input.answers ?? {});
	let captureId: string | null = null;
	let created = false;
	if (raw) {
		const r = await createCapture(db, { client_id: `checkin-${input.date}`, raw_input: raw, source: 'text', date: input.date, tags: ['checkin'] }, tz, now);
		captureId = r.capture.id;
		created = r.created;
		if (created && input.mood && Number.isInteger(input.mood) && input.mood >= 1 && input.mood <= 5) {
			const page = await db.prepare('SELECT id FROM journal WHERE source_capture_id = ?').bind(captureId).first<{ id: string }>();
			if (page) await setMood(db, page.id, input.mood);
		}
	}
	if (input.oneThing) await answerOneThing(db, input.date, input.oneThing);
	if (input.tomorrow?.trim()) {
		const next = addDays(input.date, 1);
		const existing = await db.prepare("SELECT 1 FROM journal WHERE type = 'intention' AND date = ?").bind(next).first();
		if (!existing) await saveIntention(db, input.tomorrow, tz, now, next);
	}
	return { captureId, created };
}

/** Last night's answer to "What would you do differently tomorrow?", for the morning. */
export async function lastNightDifferently(db: D1Database, today: string): Promise<{ text: string; journal_id: string } | null> {
	const page = await checkinPage(db, addDays(today, -1));
	if (!page?.source_capture_id) return null;
	const cap = await db.prepare('SELECT raw_input FROM captures WHERE id = ?').bind(page.source_capture_id).first<{ raw_input: string }>();
	const q = CHECKIN_QUESTIONS.find((x) => x.id === 'differently')!.text;
	const block = cap?.raw_input.split(/\n\n/).find((b) => b.startsWith(`${q}\n`));
	const text = block?.slice(q.length + 1).trim();
	return text ? { text, journal_id: page.id } : null;
}
