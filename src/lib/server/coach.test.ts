import { describe, expect, it } from 'vitest';
import type { AiRunner } from './ai';
import { createCapture, getCapture } from './captures';
import { COACH_DAILY_CAP, coachReply, latestCoachReply, validateReply } from './coach';
import { testDb, testKv } from './testdb';
import { ALFRED_DAILY_NEURONS, recordUsage } from './usage';

const TZ = 'Asia/Singapore';
const NOW = new Date('2026-12-01T12:00:00Z');
const ENTRY =
	'Skipped the gym again tonight because I got home at nine and just crashed on the sofa with my phone. I keep telling myself tomorrow will be different but honestly the evenings keep getting away from me.';

function fakeAi(response: unknown): AiRunner & { calls: number } {
	const ai = { calls: 0, run: async () => (ai.calls++, { response }) };
	return ai;
}
const env = (ai: AiRunner) => ({ DB: testDb(), KV: testKv(), AI: ai });
const good = { quote: 'the evenings keep getting away from me', question: 'What usually happens in the hour after you get home?' };

describe('validateReply (coach senate D1–D3)', () => {
	const own = [ENTRY];
	it('keeps a real quote and one short open question', () => {
		expect(validateReply(good, own, [])).toEqual(good);
	});
	it('drops an invented or paraphrased quote', () => {
		expect(validateReply({ ...good, quote: 'my evenings are a mess lately' }, own, [])).toBeNull();
	});
	it('drops a quote under four words, or one that is most of the entry', () => {
		expect(validateReply({ ...good, quote: 'just crashed' }, own, [])).toBeNull();
		expect(validateReply({ ...good, quote: ENTRY.slice(0, 160) }, own, [])).toBeNull();
	});
	it('drops advice, praise and therapy-speak', () => {
		for (const q of [
			'What would a 10-minute version of the gym look like?',
			'Have you considered going in the morning?',
			'Could you try leaving your phone in another room?',
			'It sounds like you are tired, what do you need?',
			'That is great progress, what helped?',
			'How can you be gentle with yourself tonight?'
		])
			expect(validateReply({ ...good, question: q }, own, [])).toBeNull();
	});
	it('one question only, under twenty words', () => {
		expect(validateReply({ ...good, question: 'Why? And what then?' }, own, [])).toBeNull();
		expect(validateReply({ ...good, question: 'What ' + 'really '.repeat(20) + 'happens?' }, own, [])).toBeNull();
		expect(validateReply({ ...good, question: 'Tell me more about the evenings.' }, own, [])).toBeNull();
	});
	it('never repeats a question from the last two weeks', () => {
		expect(validateReply(good, own, ['What usually happens in the hour after you get home?'])).toBeNull();
	});
});

describe('delta pass findings (coach senate)', () => {
	it('A: stays silent on other ways of saying it', async () => {
		for (const extra of ['Some nights I just want to end my life.', "Honestly I don't want to be here anymore.", 'There is no reason to live like this.']) {
			const ai = fakeAi(good);
			const e = env(ai);
			const { capture } = await createCapture(e.DB, { client_id: `dx-${extra.length}`, raw_input: `${ENTRY} ${extra}`, source: 'text' }, TZ, NOW);
			expect(await coachReply(e, capture.id, TZ, NOW), extra).toBe('silent');
			expect(ai.calls).toBe(0);
		}
	});
	it('B: stays silent on a long list of tasks', async () => {
		const ai = fakeAi({ quote: 'renew the car insurance, pay the electricity bill', question: 'What makes the bills pile up for you?' });
		const e = env(ai);
		const raw = 'Buy milk and eggs, call the dentist to move Thursday, email Sam the invoice, book flights for March, renew the car insurance, pay the electricity bill and pick up the dry cleaning';
		const { capture } = await createCapture(e.DB, { client_id: 'task1', raw_input: raw, source: 'text' }, TZ, NOW);
		await e.DB.prepare('UPDATE captures SET proposal = ? WHERE id = ?').bind(JSON.stringify({ entry_type: 'other', items: [{ kind: 'task', title: 'Buy milk' }, { kind: 'task', title: 'Pay bill' }] }), capture.id).run();
		expect(await coachReply(e, capture.id, TZ, NOW)).toBe('silent');
		expect(ai.calls).toBe(0);
	});
	it('C: fix-shaped questions are advice too', () => {
		for (const q of ['What will you do differently next time?', 'So what if you left your phone in the car?', 'What would help you get to the gym tomorrow?'])
			expect(validateReply({ ...good, question: q }, [ENTRY], []), q).toBeNull();
	});
	it('D: a banned word inside another word is fine', () => {
		const own = [ENTRY + ' We drove out to the country on Saturday and it felt like a reset.'];
		expect(validateReply({ quote: 'we drove out to the country', question: 'What did that drive give you?' }, own, [])).not.toBeNull();
		expect(validateReply({ ...good, question: 'What made this entry feel different from the others?' }, [ENTRY], [])).not.toBeNull();
	});
	it('F: the daily cap counts replies still being written', async () => {
		const e = env(fakeAi(good));
		for (let i = 0; i < COACH_DAILY_CAP; i++) {
			await e.DB.prepare("INSERT INTO captures (id, client_id, raw_input, source, status, created_at) VALUES (?, ?, 'x', 'text', 'filed', ?)").bind(`p${i}`, `p${i}`, NOW.toISOString()).run();
			await e.DB.prepare("INSERT INTO coach_replies (capture_id, status, created_at) VALUES (?, ?, ?)").bind(`p${i}`, i ? 'shown' : 'pending', NOW.toISOString()).run();
		}
		const { capture } = await createCapture(e.DB, { client_id: 'c1', raw_input: ENTRY, source: 'text' }, TZ, NOW);
		expect(await coachReply(e, capture.id, TZ, NOW)).toBe('silent');
	});
});

describe('coachReply', () => {
	it('answers an entry with your own words and a question, kept apart from the entry', async () => {
		const e = env(fakeAi(good));
		const { capture } = await createCapture(e.DB, { client_id: 'c1', raw_input: ENTRY, source: 'text' }, TZ, NOW);
		expect(await coachReply(e, capture.id, TZ, NOW)).toBe('shown');
		const r = await latestCoachReply(e.DB);
		expect(r).toMatchObject({ capture_id: capture.id, quote: good.quote, question: good.question });
		// Nothing of Alfred's is written into the entry or the capture.
		const page = await e.DB.prepare('SELECT body FROM journal WHERE source_capture_id = ?').bind(capture.id).first<{ body: string }>();
		expect(page!.body).not.toContain('?');
		expect((await getCapture(e.DB, capture.id))!.raw_input).toBe(ENTRY);
	});
	it('runs once per entry, even if called again', async () => {
		const ai = fakeAi(good);
		const e = env(ai);
		const { capture } = await createCapture(e.DB, { client_id: 'c1', raw_input: ENTRY, source: 'text' }, TZ, NOW);
		await coachReply(e, capture.id, TZ, NOW);
		expect(await coachReply(e, capture.id, TZ, NOW)).toBe('skipped');
		expect(ai.calls).toBe(1);
	});
	it('stays silent, without calling the AI, on a short entry', async () => {
		const ai = fakeAi(good);
		const e = env(ai);
		const { capture } = await createCapture(e.DB, { client_id: 'c1', raw_input: 'Buy milk and call mum.', source: 'text' }, TZ, NOW);
		expect(await coachReply(e, capture.id, TZ, NOW)).toBe('silent');
		expect(ai.calls).toBe(0);
	});
	it('stays silent on words of distress', async () => {
		const ai = fakeAi(good);
		const e = env(ai);
		const raw = `${ENTRY} Some nights I feel like I want to disappear and that there is no point to any of it.`;
		const { capture } = await createCapture(e.DB, { client_id: 'c1', raw_input: raw, source: 'text' }, TZ, NOW);
		expect(await coachReply(e, capture.id, TZ, NOW)).toBe('silent');
		expect(ai.calls).toBe(0);
	});
	it('never replies to an answer to its own question', async () => {
		const ai = fakeAi(good);
		const e = env(ai);
		const first = await createCapture(e.DB, { client_id: 'c1', raw_input: ENTRY, source: 'text' }, TZ, NOW);
		await coachReply(e, first.capture.id, TZ, NOW);
		const answer = await createCapture(e.DB, { client_id: 'c2', raw_input: ENTRY.replace('gym', 'pool'), source: 'text', reply_to: first.capture.id }, TZ, NOW);
		expect(await coachReply(e, answer.capture.id, TZ, NOW)).toBe('silent');
		expect(ai.calls).toBe(1);
		const r = await e.DB.prepare('SELECT answer_capture_id FROM coach_replies WHERE capture_id = ?').bind(first.capture.id).first<{ answer_capture_id: string }>();
		expect(r!.answer_capture_id).toBe(answer.capture.id);
	});
	it('stays silent when the model invents a quote, with no canned fallback', async () => {
		const e = env(fakeAi({ quote: 'I hate the gym', question: 'Why is that?' }));
		const { capture } = await createCapture(e.DB, { client_id: 'c1', raw_input: ENTRY, source: 'text' }, TZ, NOW);
		expect(await coachReply(e, capture.id, TZ, NOW)).toBe('silent');
		expect(await latestCoachReply(e.DB)).toBeNull();
	});
	it('pauses first: from half the AI budget, no replies (D6)', async () => {
		const ai = fakeAi(good);
		const e = env(ai);
		await recordUsage(e.KV, ALFRED_DAILY_NEURONS * 0.5, NOW);
		const { capture } = await createCapture(e.DB, { client_id: 'c1', raw_input: ENTRY, source: 'text' }, TZ, NOW);
		expect(await coachReply(e, capture.id, TZ, NOW)).toBe('silent');
		expect(ai.calls).toBe(0);
	});
	it(`at most ${COACH_DAILY_CAP} replies a day`, async () => {
		const e = env(fakeAi(good));
		for (let i = 0; i < COACH_DAILY_CAP; i++)
			await e.DB.prepare("INSERT INTO captures (id, client_id, raw_input, source, status, created_at) VALUES (?, ?, 'x', 'text', 'filed', ?)").bind(`p${i}`, `p${i}`, NOW.toISOString()).run();
		for (let i = 0; i < COACH_DAILY_CAP; i++)
			await e.DB.prepare("INSERT INTO coach_replies (capture_id, status, quote, question, created_at) VALUES (?, 'shown', 'a b c d', ?, ?)").bind(`p${i}`, `Q${i}?`, NOW.toISOString()).run();
		const { capture } = await createCapture(e.DB, { client_id: 'c1', raw_input: ENTRY, source: 'text' }, TZ, NOW);
		expect(await coachReply(e, capture.id, TZ, NOW)).toBe('silent');
	});
	it("quotes only the owner's words from a check-in, never Alfred's own questions", async () => {
		const e = env(fakeAi({ quote: 'What would you do differently tomorrow', question: 'What do you notice about that?' }));
		const raw = `What would you do differently tomorrow?\n${ENTRY}`;
		const { capture } = await createCapture(e.DB, { client_id: 'c1', raw_input: raw, source: 'text' }, TZ, NOW);
		expect(await coachReply(e, capture.id, TZ, NOW)).toBe('silent');
	});
});
