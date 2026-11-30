import { describe, expect, it } from 'vitest';
import { CLEAN_MODEL, type AiRunner } from './ai';
import { answerCapture, createCapture, discardCapture, failStale, getCapture, journalFor, processCapture, retryCapture } from './captures';
import { search } from './search';
import { testDb, testKv } from './testdb';
import { ALFRED_DAILY_NEURONS, recordUsage } from './usage';

const NOW = new Date('2026-11-30T01:15:00Z'); // 09:15 Singapore
const TZ = 'Asia/Singapore';

const task = (title: string, o: Record<string, unknown> = {}) => ({
	kind: 'task',
	title,
	details: '',
	intent: 'commitment',
	due_date: null,
	priority: null,
	project: null,
	horizon: null,
	frequency: null,
	entry_date: null,
	tags: [],
	related_goal_id: null,
	related_habit_id: null,
	duplicate_of_id: null,
	...o
});

function fakeAi(opts: { proposal?: unknown; edits?: unknown; garbage?: boolean } = {}): AiRunner & { calls: { model: string; input: Record<string, unknown> }[] } {
	const calls: { model: string; input: Record<string, unknown> }[] = [];
	return {
		calls,
		async run(model, input) {
			calls.push({ model, input });
			if (model === CLEAN_MODEL) return { response: { edits: opts.edits ?? [] } };
			if (opts.garbage) return { response: 'I cannot help with that' };
			return { response: opts.proposal ?? { summary: 'You mentioned one thing to do.', entry_type: 'struggle', items: [task('Email Priya the deck')], clarifying_question: null } };
		}
	};
}

function env(ai: AiRunner = fakeAi()) {
	return { DB: testDb(), KV: testKv(), AI: ai };
}

const RAW = 'um long day. need to email Priya the deck and i recieve too many emails honestly';

describe('createCapture', () => {
	it('saves the words and the journal page at once, before any AI', async () => {
		const e = env();
		const { capture, created } = await createCapture(e.DB, { client_id: 'c1', raw_input: RAW, source: 'voice' }, TZ, NOW);
		expect(created).toBe(true);
		expect(capture).toMatchObject({ raw_input: RAW, status: 'processing', source: 'voice' });
		const j = (await journalFor(e.DB, capture.id))!;
		expect(j).toMatchObject({ date: '2026-11-30', clean_method: 'mechanical', body: 'Long day. Need to email Priya the deck and I recieve too many emails honestly.' });
		expect(j.title).toBe('Long day. Need to email Priya the deck');
	});
	it('same client_id returns the same capture and one journal page', async () => {
		const e = env();
		const a = await createCapture(e.DB, { client_id: 'c1', raw_input: RAW, source: 'text' }, TZ, NOW);
		const b = await createCapture(e.DB, { client_id: 'c1', raw_input: RAW, source: 'text' }, TZ, NOW);
		expect(b.created).toBe(false);
		expect(b.capture.id).toBe(a.capture.id);
		expect((await e.DB.prepare('SELECT COUNT(*) AS n FROM journal').first<{ n: number }>())!.n).toBe(1);
	});
	it('a capture at 23:50 Singapore is dated that day', async () => {
		const e = env();
		const { capture } = await createCapture(e.DB, { client_id: 'c2', raw_input: 'late one', source: 'text' }, TZ, new Date('2026-11-30T15:50:00Z'));
		expect((await journalFor(e.DB, capture.id))!.date).toBe('2026-11-30');
	});
});

describe('processCapture', () => {
	it('sorts into review, tidies the page with safe edits, labels it, indexes both', async () => {
		const ai = fakeAi({ edits: [{ from: 'recieve', to: 'receive', class: 'spelling' }, { from: 'honestly', to: 'truly', class: 'spelling' }] });
		const e = env(ai);
		const { capture } = await createCapture(e.DB, { client_id: 'c1', raw_input: RAW, source: 'text' }, TZ, NOW);
		const c = await processCapture(e, capture.id, NOW);
		expect(c.status).toBe('review');
		expect(c.proposal!.items[0]).toMatchObject({ kind: 'task', title: 'Email Priya the deck', include: true });
		const j = (await journalFor(e.DB, capture.id))!;
		expect(j.body).toBe('Long day. Need to email Priya the deck and I receive too many emails honestly.');
		expect(j.clean_method).toBe('ai');
		expect(j.type).toBe('struggle');
		expect(JSON.parse(j.applied_edits!)).toEqual([{ from: 'recieve', to: 'receive', class: 'spelling' }]);
		expect((await search(e.DB, 'recieve')).map((h) => h.kind)).toContain('capture');
		expect((await search(e.DB, 'receive')).map((h) => h.kind)).toContain('journal');
		expect(c.raw_input).toBe(RAW);
	});
	it('extraction reads the raw words; the entry is data', async () => {
		const ai = fakeAi();
		const e = env(ai);
		const { capture } = await createCapture(e.DB, { client_id: 'c1', raw_input: RAW, source: 'text' }, TZ, NOW);
		await processCapture(e, capture.id, NOW);
		const sort = ai.calls.find((c) => c.model !== CLEAN_MODEL)!;
		expect(JSON.stringify(sort.input)).toContain('um long day');
	});
	it('a question puts the capture in question', async () => {
		const e = env(fakeAi({ proposal: { summary: 'Something to start.', entry_type: 'other', items: [], clarifying_question: 'Start what?' } }));
		const { capture } = await createCapture(e.DB, { client_id: 'c1', raw_input: 'start the thing monday', source: 'text' }, TZ, NOW);
		expect((await processCapture(e, capture.id, NOW)).status).toBe('question');
	});
	it('nothing noticed and no question: the page is simply kept', async () => {
		const e = env(fakeAi({ proposal: { summary: 'A quiet entry.', entry_type: 'reflection', items: [], clarifying_question: null } }));
		const { capture } = await createCapture(e.DB, { client_id: 'c1', raw_input: 'Sat with my tea. Felt fine.', source: 'text' }, TZ, NOW);
		expect((await processCapture(e, capture.id, NOW)).status).toBe('filed');
	});
	it('at the AI cap it waits, the AI is never called, and the page keeps its mechanical tidy', async () => {
		const ai = fakeAi();
		const e = env(ai);
		await recordUsage(e.KV, ALFRED_DAILY_NEURONS, NOW);
		const { capture } = await createCapture(e.DB, { client_id: 'c1', raw_input: RAW, source: 'text' }, TZ, NOW);
		expect((await processCapture(e, capture.id, NOW)).status).toBe('waiting');
		expect(ai.calls).toHaveLength(0);
		expect((await journalFor(e.DB, capture.id))!.clean_method).toBe('mechanical');
	});
	it('garbage twice: failed with an error, raw words untouched', async () => {
		const e = env(fakeAi({ garbage: true }));
		const { capture } = await createCapture(e.DB, { client_id: 'c1', raw_input: RAW, source: 'text' }, TZ, NOW);
		const c = await processCapture(e, capture.id, NOW);
		expect(c.status).toBe('failed');
		expect(c.error).toBeTruthy();
		expect(c.raw_input).toBe(RAW);
	});
	it('never overwrites a page the owner edited', async () => {
		const e = env(fakeAi({ edits: [{ from: 'recieve', to: 'receive', class: 'spelling' }] }));
		const { capture } = await createCapture(e.DB, { client_id: 'c1', raw_input: RAW, source: 'text' }, TZ, NOW);
		await e.DB.prepare("UPDATE journal SET body = 'mine', clean_method = 'owner' WHERE source_capture_id = ?").bind(capture.id).run();
		await processCapture(e, capture.id, NOW);
		expect((await journalFor(e.DB, capture.id))!.body).toBe('mine');
	});
	it('a short task-only note-to-self stays out of the journal timeline (D9)', async () => {
		const e = env(fakeAi({ proposal: { summary: 'One task.', entry_type: 'other', items: [task('Call mum')], clarifying_question: null } }));
		const { capture } = await createCapture(e.DB, { client_id: 'c1', raw_input: 'remind me to call mum', source: 'text' }, TZ, NOW);
		await processCapture(e, capture.id, NOW);
		expect((await journalFor(e.DB, capture.id))!.quick).toBe(1);
		const e2 = env();
		const longRaw = `${RAW}. It has been a lot this week and I keep putting things off, so writing it down helps me see it clearly.`;
		const long = await createCapture(e2.DB, { client_id: 'c2', raw_input: longRaw, source: 'text' }, TZ, NOW);
		await processCapture(e2, long.capture.id, NOW);
		expect((await journalFor(e2.DB, long.capture.id))!.quick).toBe(0);
	});
});

describe('answer, retry, discard, stale', () => {
	it('an answer is stored and sent with the entry', async () => {
		const ai = fakeAi({ proposal: { summary: 'x', entry_type: 'other', items: [], clarifying_question: 'Start what?' } });
		const e = env(ai);
		const { capture } = await createCapture(e.DB, { client_id: 'c1', raw_input: 'start the thing monday', source: 'text' }, TZ, NOW);
		await processCapture(e, capture.id, NOW);
		const c = await answerCapture(e, capture.id, 'Running', NOW);
		expect(c.answers).toEqual(['Running']);
		expect(JSON.stringify(ai.calls.filter((x) => x.model !== CLEAN_MODEL).at(-1)!.input)).toContain('Answer: Running');
		// The page was already offered for tidying once; an answer does not ask again.
		expect(ai.calls.filter((x) => x.model === CLEAN_MODEL)).toHaveLength(1);
	});
	it('retry processes a failed capture again', async () => {
		const e = env(fakeAi({ garbage: true }));
		const { capture } = await createCapture(e.DB, { client_id: 'c1', raw_input: RAW, source: 'text' }, TZ, NOW);
		await processCapture(e, capture.id, NOW);
		const ok = { ...e, AI: fakeAi() };
		expect((await retryCapture(ok, capture.id, NOW)).status).toBe('review');
	});
	it('discarding dismisses what Alfred noticed but keeps the page', async () => {
		const e = env();
		const { capture } = await createCapture(e.DB, { client_id: 'c1', raw_input: RAW, source: 'text' }, TZ, NOW);
		await processCapture(e, capture.id, NOW);
		expect((await discardCapture(e.DB, capture.id)).status).toBe('discarded');
		expect(await journalFor(e.DB, capture.id)).not.toBeNull();
	});
	it('failStale fails captures stuck processing for over 90 s', async () => {
		const e = env();
		const old = await createCapture(e.DB, { client_id: 'old', raw_input: 'a', source: 'text' }, TZ, new Date(NOW.getTime() - 120_000));
		const fresh = await createCapture(e.DB, { client_id: 'new', raw_input: 'b', source: 'text' }, TZ, new Date(NOW.getTime() - 10_000));
		await failStale(e.DB, NOW);
		expect((await getCapture(e.DB, old.capture.id))!.status).toBe('failed');
		expect((await getCapture(e.DB, fresh.capture.id))!.status).toBe('processing');
	});
});

describe('answer and retry only where they make sense', () => {
	it('an answer to a capture that is already filed changes nothing and calls no AI', async () => {
		const ai = fakeAi();
		const e = env(ai);
		const { capture } = await createCapture(e.DB, { client_id: 'c1', raw_input: RAW, source: 'text' }, TZ, NOW);
		await e.DB.prepare("UPDATE captures SET status = 'filed' WHERE id = ?").bind(capture.id).run();
		const c = await answerCapture(e, capture.id, 'Running', NOW);
		expect(c.status).toBe('filed');
		expect(ai.calls).toHaveLength(0);
	});
	it('retry on a capture waiting for review does not sort it again', async () => {
		const ai = fakeAi();
		const e = env(ai);
		const { capture } = await createCapture(e.DB, { client_id: 'c1', raw_input: RAW, source: 'text' }, TZ, NOW);
		await processCapture(e, capture.id, NOW);
		const before = ai.calls.length;
		expect((await retryCapture(e, capture.id, NOW)).status).toBe('review');
		expect(ai.calls).toHaveLength(before);
	});
});
