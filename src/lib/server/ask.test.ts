import { describe, expect, it } from 'vitest';
import type { AiRunner } from './ai';
import { ask, gatherSources } from './ask';
import { indexStmt } from './search';
import { testDb, testKv } from './testdb';
import { ALFRED_DAILY_NEURONS, recordUsage } from './usage';

const NOW = new Date('2026-11-30T01:15:00Z');

function fakeAi(response: string): AiRunner & { calls: Record<string, unknown>[] } {
	const calls: Record<string, unknown>[] = [];
	return { calls, run: async (_m, input) => (calls.push(input), { response }) };
}

async function page(db: D1Database, id: string, date: string, body: string) {
	await db.batch([
		db.prepare('INSERT INTO journal (id, date, title, body, created_at) VALUES (?, ?, ?, ?, ?)').bind(id, date, body.slice(0, 20), body, `${date}T10:00:00Z`),
		...indexStmt(db, 'journal', id, body.slice(0, 20), body, date)
	]);
}

describe('ask', () => {
	it('answers from the owner own records, citing them', async () => {
		const db = testDb();
		await page(db, 'j1', '2026-11-28', 'Gym felt great this morning');
		const ai = fakeAi('On 28 Nov you wrote that the gym felt great [journal:j1].');
		const r = await ask({ DB: db, KV: testKv(), AI: ai }, 'what did I say about the gym?', NOW);
		expect(r).toMatchObject({ ok: true });
		expect(JSON.stringify(ai.calls[0])).toContain('[journal:j1]');
		if (r.ok) expect(r.answer).toContain('[journal:j1]');
	});
	it('drops citations to records that were not given', async () => {
		const db = testDb();
		await page(db, 'j1', '2026-11-28', 'Gym felt great this morning');
		const r = await ask({ DB: db, KV: testKv(), AI: fakeAi('Yes [journal:j1] and [task:made-up].') }, 'gym', NOW);
		expect(r.ok && r.answer).toBe('Yes [journal:j1] and.');
	});
	it('with nothing written yet, says so without calling the AI', async () => {
		const ai = fakeAi('x');
		expect(await ask({ DB: testDb(), KV: testKv(), AI: ai }, 'anything?', NOW)).toEqual({ ok: false, reason: 'empty' });
		expect(ai.calls).toHaveLength(0);
	});
	it('pauses at 70% of the allowance without calling the AI', async () => {
		const db = testDb();
		await page(db, 'j1', '2026-11-28', 'Gym felt great');
		const kv = testKv();
		await recordUsage(kv, ALFRED_DAILY_NEURONS * 0.75, NOW);
		const ai = fakeAi('x');
		expect(await ask({ DB: db, KV: kv, AI: ai }, 'gym', NOW)).toEqual({ ok: false, reason: 'paused' });
		expect(ai.calls).toHaveLength(0);
	});
	it('gatherSources pads with recent pages when search finds little', async () => {
		const db = testDb();
		await page(db, 'j1', '2026-11-28', 'Gym felt great');
		for (let i = 0; i < 6; i++) await page(db, `r${i}`, `2026-11-2${i}`, `Other day number ${i}`);
		const s = await gatherSources(db, 'gym');
		expect(s[0].ref_id).toBe('j1');
		expect(s.length).toBeGreaterThanOrEqual(5);
		expect(new Set(s.map((x) => x.ref_id)).size).toBe(s.length);
	});
});
