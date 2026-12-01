// A capture is one thing the owner said or typed. Saving it writes the journal
// page at once, in their own words (senate D1, D2). The AI then works in the
// background: sorting what it noticed, and proposing small tidy-ups to the page.
import { addDays, localHour, todayIn } from '$lib/time';
import { DEFAULT_CHAT_MODEL, type AiRunner } from './ai';
import { CLEAN_MODEL } from './ai';
import { CLEAN_VERSION, cleanWithAi, mechanicalClean, titleFrom } from './clean';
import { getSettings, newId, nowIso, parseJson } from './db';
import { extract, loadContext, type Proposal } from './extract';
import { indexStmt } from './search';
import { aiState, allowed } from './usage';

export type CaptureStatus = 'processing' | 'waiting' | 'question' | 'review' | 'failed' | 'filing' | 'filed' | 'discarded';

export type FiledRef = { kind: 'task' | 'goal' | 'habit' | 'habit_log' | 'note' | 'event' | 'person'; id: string; title: string };

export type Capture = {
	id: string;
	client_id: string;
	raw_input: string;
	source: 'voice' | 'text';
	status: CaptureStatus;
	summary: string | null;
	question: string | null;
	answers: string[];
	proposal: Proposal | null;
	filed_refs: FiledRef[];
	error: string | null;
	created_at: string;
	processed_at: string | null;
	filed_at: string | null;
	/** Set when this answers one of Alfred's questions (coach senate D7). */
	reply_to?: string | null;
};

export type JournalRow = {
	id: string;
	date: string;
	title: string;
	body: string;
	type: string;
	tags: string;
	clean_method: 'mechanical' | 'ai' | 'owner';
	clean_model: string | null;
	clean_version: number | null;
	applied_edits: string | null;
	quick: number;
	mood: number | null;
	source_capture_id: string | null;
	created_at: string;
};

type Row = Omit<Capture, 'answers' | 'proposal' | 'filed_refs'> & { answers: string; proposal: string | null; filed_refs: string | null };

function toCapture(r: Row): Capture {
	return { ...r, answers: parseJson<string[]>(r.answers, []), proposal: parseJson<Proposal | null>(r.proposal, null), filed_refs: parseJson<FiledRef[]>(r.filed_refs, []) };
}

export async function getCapture(db: D1Database, id: string): Promise<Capture | null> {
	const r = await db.prepare('SELECT * FROM captures WHERE id = ?').bind(id).first<Row>();
	return r ? toCapture(r) : null;
}

export async function listCaptures(db: D1Database, opts: { status?: CaptureStatus[]; limit?: number } = {}): Promise<Capture[]> {
	const where = opts.status?.length ? `WHERE status IN (${opts.status.map(() => '?').join(',')})` : '';
	const rows = await db
		.prepare(`SELECT * FROM captures ${where} ORDER BY created_at DESC LIMIT ?`)
		.bind(...(opts.status ?? []), opts.limit ?? 100)
		.all<Row>();
	return rows.results.map(toCapture);
}

export async function journalFor(db: D1Database, captureId: string): Promise<JournalRow | null> {
	return db.prepare('SELECT * FROM journal WHERE source_capture_id = ?').bind(captureId).first<JournalRow>();
}

export const MAX_INPUT_CHARS = 20_000;

/** Saves the words and their journal page in one atomic batch. Idempotent on client_id. */
export async function createCapture(
	db: D1Database,
	input: { client_id: string; raw_input: string; source: 'voice' | 'text'; date?: string; tags?: string[]; reply_to?: string | null },
	tz: string,
	now: Date = new Date()
): Promise<{ capture: Capture; created: boolean }> {
	const existing = await db.prepare('SELECT * FROM captures WHERE client_id = ?').bind(input.client_id).first<Row>();
	if (existing) return { capture: toCapture(existing), created: false };

	const id = newId();
	const journalId = newId();
	const at = nowIso(now);
	// Before 04:00 still belongs to the day that is ending, as on Today and in the check-in.
	const date = input.date ?? (localHour(tz, now) < 4 ? addDays(todayIn(tz, now), -1) : todayIn(tz, now));
	const body = mechanicalClean(input.raw_input);
	const title = titleFrom(input.raw_input) || date;
	try {
		await db.batch([
			db
				.prepare("INSERT INTO captures (id, client_id, raw_input, source, status, reply_to, created_at) VALUES (?, ?, ?, ?, 'processing', ?, ?)")
				.bind(id, input.client_id, input.raw_input, input.source, input.reply_to ?? null, at),
			db
				.prepare("INSERT INTO journal (id, date, title, body, type, tags, clean_method, source_capture_id, created_at) VALUES (?, ?, ?, ?, 'reflection', ?, 'mechanical', ?, ?)")
				.bind(journalId, date, title, body, JSON.stringify(input.tags ?? []), id, at),
			...indexStmt(db, 'capture', id, title, input.raw_input, date),
			...indexStmt(db, 'journal', journalId, title, body, date),
			db.prepare('INSERT OR IGNORE INTO settings (id) VALUES (1)'),
			db.prepare('UPDATE settings SET last_capture_at = ? WHERE id = 1').bind(at)
		]);
	} catch (e) {
		// Two sends of the same capture raced: the other one won.
		const again = await db.prepare('SELECT * FROM captures WHERE client_id = ?').bind(input.client_id).first<Row>();
		if (again) return { capture: toCapture(again), created: false };
		throw e;
	}
	return { capture: (await getCapture(db, id))!, created: true };
}

export type ProcessEnv = { DB: D1Database; KV: KVNamespace; AI: AiRunner };

const words = (s: string) => s.split(/\s+/).filter(Boolean).length;

async function tidyPage(env: ProcessEnv, capture: Capture, now: Date): Promise<void> {
	const page = await journalFor(env.DB, capture.id);
	// Frozen once tidied, edited, or already asked once (D4): clean_version marks an attempt.
	if (!page || page.clean_method !== 'mechanical' || page.clean_version !== null) return;
	if (!allowed(await aiState(env.KV, now), 'clean')) return;
	const r = await cleanWithAi(env, capture.raw_input, page.body, now);
	const tried = () => env.DB.prepare('UPDATE journal SET clean_version = ? WHERE id = ?').bind(CLEAN_VERSION, page.id).run();
	if (!r.ok) {
		// Paused or out of allowance: try again later. Anything else: keep the mechanical tidy.
		if (r.reason !== 'paused' && r.reason !== 'quota') await tried();
		return;
	}
	if (!r.applied.length) {
		await tried();
		return;
	}
	const updated = await env.DB.prepare(
		"UPDATE journal SET body = ?, clean_method = 'ai', clean_model = ?, clean_version = ?, applied_edits = ? WHERE id = ? AND clean_method = 'mechanical'"
	)
		.bind(r.text, CLEAN_MODEL, CLEAN_VERSION, JSON.stringify(r.applied), page.id)
		.run();
	// The owner may have edited the page while Alfred was tidying: then their words stay, in search too.
	if (updated.meta.changes === 1) await env.DB.batch(indexStmt(env.DB, 'journal', page.id, page.title, r.text, page.date));
}

async function sort(env: ProcessEnv, capture: Capture, now: Date): Promise<void> {
	const settings = await getSettings(env.DB);
	const ctx = await loadContext(env.DB, settings.timezone, now);
	const r = await extract(env.AI, env.KV, settings.ai_model ?? DEFAULT_CHAT_MODEL, capture.raw_input, ctx, capture.answers, now);
	const at = nowIso(now);
	if (!r.ok) {
		const waiting = r.reason === 'paused' || r.reason === 'quota';
		await env.DB.prepare('UPDATE captures SET status = ?, error = ?, processed_at = ? WHERE id = ?')
			.bind(waiting ? 'waiting' : 'failed', waiting ? null : "Alfred couldn't read this one. Your words are saved.", at, capture.id)
			.run();
		return;
	}
	const p = r.value;
	const status: CaptureStatus = p.clarifying_question ? 'question' : p.items.length ? 'review' : 'filed';
	const quick = words(capture.raw_input) <= 25 && p.items.length > 0 && p.items.every((i) => i.kind === 'task') ? 1 : 0;
	await env.DB.batch([
		env.DB.prepare('UPDATE captures SET status = ?, summary = ?, question = ?, proposal = ?, error = NULL, processed_at = ?, filed_at = ? WHERE id = ?').bind(
			status,
			p.summary,
			p.clarifying_question,
			JSON.stringify(p),
			at,
			status === 'filed' ? at : null,
			capture.id
		),
		env.DB.prepare("UPDATE journal SET type = ?, quick = ? WHERE source_capture_id = ? AND type != 'intention'").bind(p.entry_type, quick, capture.id)
	]);
}

/** Runs the AI work for a capture: sorting and tidying, independently (senate D5). */
export async function processCapture(env: ProcessEnv, id: string, now: Date = new Date()): Promise<Capture> {
	const capture = await getCapture(env.DB, id);
	if (!capture) throw new Error('No such capture');
	if (capture.status === 'filed' || capture.status === 'discarded') return capture;
	await Promise.all([sort(env, capture, now), tidyPage(env, capture, now).catch(() => undefined)]);
	return (await getCapture(env.DB, id))!;
}

export async function answerCapture(env: ProcessEnv, id: string, answer: string, now: Date = new Date()): Promise<Capture> {
	const c = await getCapture(env.DB, id);
	if (!c) throw new Error('No such capture');
	// Only a capture asking a question takes an answer: re-sorting a filed one would offer its chips again.
	if (c.status !== 'question') return c;
	const answers = [...c.answers, answer.trim().slice(0, 500)].slice(-5);
	const claim = await env.DB.prepare("UPDATE captures SET answers = ?, status = 'processing' WHERE id = ? AND status = 'question'").bind(JSON.stringify(answers), id).run();
	if (claim.meta.changes !== 1) return (await getCapture(env.DB, id))!;
	return processCapture(env, id, now);
}

/** Sorts a failed or waiting capture again; anything else is returned as it is. */
export async function retryCapture(env: ProcessEnv, id: string, now: Date = new Date()): Promise<Capture> {
	const claim = await env.DB.prepare("UPDATE captures SET status = 'processing', error = NULL WHERE id = ? AND status IN ('failed', 'waiting')").bind(id).run();
	if (claim.meta.changes !== 1) {
		const c = await getCapture(env.DB, id);
		if (!c) throw new Error('No such capture');
		return c;
	}
	return processCapture(env, id, now);
}

/** Dismisses what Alfred noticed. The journal page is the owner's and stays. */
export async function discardCapture(db: D1Database, id: string): Promise<Capture> {
	await db.prepare("UPDATE captures SET status = 'discarded' WHERE id = ? AND status NOT IN ('filed', 'filing')").bind(id).run();
	return (await getCapture(db, id))!;
}

/** Background work that never finished: show it as failed so it can be retried. */
export async function failStale(db: D1Database, now: Date = new Date()): Promise<void> {
	await db
		.prepare("UPDATE captures SET status = 'failed', error = 'Took too long — try again.' WHERE status = 'processing' AND created_at < ? AND (processed_at IS NULL OR processed_at < ?)")
		.bind(nowIso(new Date(now.getTime() - 90_000)), nowIso(new Date(now.getTime() - 90_000)))
		.run();
}
