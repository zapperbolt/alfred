import { describe, expect, it } from 'vitest';
import type { AiRunner } from './ai';
import { exportAll, writeBackup } from './backup';
import { createCapture } from './captures';
import { runHourly, runScheduled } from './cron';
import { createTask, getTask } from './records/tasks';
import { buildBriefing, lapseFollowUps, reflect, validateLearnings } from './reflect';
import { testDb, testKv } from './testdb';
import { ALFRED_DAILY_NEURONS, recordUsage } from './usage';

const TZ = 'Asia/Singapore';

function fakeAi(response: unknown): AiRunner & { calls: { model: string; input: Record<string, unknown> }[] } {
	const calls: { model: string; input: Record<string, unknown> }[] = [];
	return { calls, run: async (model, input) => (calls.push({ model, input }), { response }) };
}

async function page(db: D1Database, id: string, date: string, body: string) {
	await db.prepare('INSERT INTO journal (id, date, title, body, created_at) VALUES (?, ?, ?, ?, ?)').bind(id, date, body.slice(0, 10), body, `${date}T05:00:00Z`).run();
}

const goodLearnings = { items: [{ quote: 'I finally ran without stopping', source_id: 'j1', question: 'What helped you keep going?' }] };

describe('validateLearnings (senate D16)', () => {
	const sources = [{ id: 'j1', text: 'Today I finally ran without stopping. Felt good.' }];
	it('keeps a real quote with a short question', () => {
		expect(validateLearnings(goodLearnings, sources)).toHaveLength(1);
	});
	it('drops an invented quote', () => {
		expect(validateLearnings({ items: [{ quote: 'I ran a marathon', source_id: 'j1', question: 'How?' }] }, sources)).toEqual([]);
	});
	it('drops AI-sounding phrases and long or non-questions', () => {
		const q = (question: string) => validateLearnings({ items: [{ quote: 'finally ran', source_id: 'j1', question }] }, sources);
		expect(q('How does this fit your journey?')).toEqual([]);
		expect(q("Remember to be kind, you've got this?")).toEqual([]);
		expect(q('That is great')).toEqual([]);
		expect(q('What ' + 'very '.repeat(25) + 'long?')).toEqual([]);
	});
	it('a quote from an unknown source is dropped', () => {
		expect(validateLearnings({ items: [{ quote: 'finally ran', source_id: 'zzz', question: 'Why?' }] }, sources)).toEqual([]);
	});
});

describe('reflect', () => {
	it('quotes the day back and writes a code-built briefing', async () => {
		const db = testDb();
		await page(db, 'j1', '2026-11-29', 'Today I finally ran without stopping. Felt good.');
		const ai = fakeAi(goodLearnings);
		expect(await reflect({ DB: db, KV: testKv(), AI: ai }, '2026-11-29', TZ, new Date('2026-11-29T19:00:00Z'))).toBe('written');
		const r = (await db.prepare("SELECT * FROM reflections WHERE date = '2026-11-29'").first<{ learnings: string; briefing: string }>())!;
		expect(r.learnings).toContain('"I finally ran without stopping" [journal:j1]');
		expect(r.learnings).toContain('What helped you keep going?');
	});
	it('never quotes a check-in question back as the owner’s words', async () => {
		const db = testDb();
		await db
			.prepare("INSERT INTO journal (id, date, title, body, tags, created_at) VALUES ('j1', '2026-11-29', 't', ?, '[\"checkin\"]', '2026-11-29T05:00:00Z')")
			.bind('What would you do differently tomorrow?\nSleep before midnight.')
			.run();
		const ai = fakeAi({ items: [{ quote: 'What would you do differently tomorrow', source_id: 'j1', question: 'Why?' }, { quote: 'Sleep before midnight', source_id: 'j1', question: 'What gets in the way?' }] });
		await reflect({ DB: db, KV: testKv(), AI: ai }, '2026-11-29', TZ, new Date('2026-11-29T19:00:00Z'));
		const r = (await db.prepare("SELECT learnings FROM reflections WHERE date = '2026-11-29'").first<{ learnings: string }>())!;
		expect(r.learnings).not.toContain('differently tomorrow');
		expect(r.learnings).toContain('"Sleep before midnight"');
	});
	it('an empty day: no AI, a briefing listing what is due', async () => {
		const db = testDb();
		await createTask(db, { title: 'Dentist', due_date: '2026-11-30' });
		const ai = fakeAi(goodLearnings);
		expect(await reflect({ DB: db, KV: testKv(), AI: ai }, '2026-11-29', TZ, new Date('2026-11-29T19:00:00Z'))).toBe('empty');
		expect(ai.calls).toHaveLength(0);
		const r = (await db.prepare("SELECT briefing FROM reflections WHERE date = '2026-11-29'").first<{ briefing: string }>())!;
		expect(r.briefing).toContain('Dentist');
	});
	it('at 70% of the allowance learnings pause, but the briefing is still written', async () => {
		const db = testDb();
		await page(db, 'j1', '2026-11-29', 'Today I finally ran without stopping.');
		const kv = testKv();
		const now = new Date('2026-11-29T19:00:00Z');
		await recordUsage(kv, ALFRED_DAILY_NEURONS * 0.75, now);
		expect(await reflect({ DB: db, KV: kv, AI: fakeAi(goodLearnings) }, '2026-11-29', TZ, now)).toBe('paused');
		expect(await db.prepare("SELECT briefing FROM reflections WHERE date = '2026-11-29'").first()).not.toBeNull();
	});
	it('the briefing never lists slips or overdue things', async () => {
		const db = testDb();
		await createTask(db, { title: 'Old thing', due_date: '2026-11-01' });
		await db.prepare("INSERT INTO habits (id, name, target_per_week, created_at) VALUES ('h', 'Gym', 3, 'x')").run();
		const monday = await buildBriefing(db, '2026-11-30');
		const tuesday = await buildBriefing(db, '2026-12-01');
		for (const b of [monday, tuesday]) {
			expect(b.toLowerCase()).not.toContain('overdue');
			expect(b).not.toContain('Old thing');
			expect(b.toLowerCase()).not.toMatch(/missed|failed|behind/);
		}
		expect(monday).toContain('Gym'); // a gentle word about habits, Mondays only
		expect(tuesday).not.toContain('Gym');
	});
});

describe('cron', () => {
	it('reflection due once at 03:00 Singapore', async () => {
		const db = testDb();
		await page(db, 'j1', '2026-11-29', 'Today I finally ran without stopping.');
		const ai = fakeAi(goodLearnings);
		const env = { DB: db, KV: testKv(), AI: ai };
		// 03:00 SGT on Monday 11-30: the reflection, and last week's review.
		await runHourly(env, new Date('2026-11-29T19:00:00Z'));
		expect(ai.calls).toHaveLength(2);
		await runHourly(env, new Date('2026-11-29T19:30:00Z'));
		expect(ai.calls).toHaveLength(2);
		await runHourly(env, new Date('2026-11-29T20:00:00Z'));
		expect(ai.calls).toHaveLength(2);
		expect(await db.prepare('SELECT period FROM reviews').first()).toEqual({ period: '2026-W48' });
		expect(await db.prepare("SELECT date FROM reflections").first()).toEqual({ date: '2026-11-29' });
	});
	it('captures that waited for the allowance are sorted when it is back', async () => {
		const db = testDb();
		const now = new Date('2026-11-30T02:00:00Z');
		const { capture } = await createCapture(db, { client_id: 'c1', raw_input: 'call mum', source: 'text' }, TZ, now);
		await db.prepare("UPDATE captures SET status = 'waiting' WHERE id = ?").bind(capture.id).run();
		const ai = fakeAi({ summary: 'x', entry_type: 'other', items: [], clarifying_question: null });
		await runHourly({ DB: db, KV: testKv(), AI: ai }, now);
		expect((await db.prepare('SELECT status FROM captures').first<{ status: string }>())!.status).toBe('filed');
	});
	it('each hourly run resumes at most 3 waiting captures, keeping one run small', async () => {
		const db = testDb();
		const now = new Date('2026-11-30T02:00:00Z');
		for (let i = 0; i < 5; i++) {
			const { capture } = await createCapture(db, { client_id: `w${i}-xxxxxxx`, raw_input: 'call mum', source: 'text' }, TZ, now);
			await db.prepare("UPDATE captures SET status = 'waiting' WHERE id = ?").bind(capture.id).run();
		}
		await runHourly({ DB: db, KV: testKv(), AI: fakeAi({ summary: 'x', entry_type: 'other', items: [], clarifying_question: null }) }, now);
		expect((await db.prepare("SELECT COUNT(*) AS n FROM captures WHERE status = 'waiting'").first<{ n: number }>())!.n).toBe(2);
	});
	it('an unanswered follow-up lets go quietly the next day', async () => {
		const db = testDb();
		const t = await createTask(db, { title: 'Run' });
		await db.prepare("UPDATE tasks SET hold = 1, follow_up = 'asked', follow_up_at = '2026-11-28T10:00:00Z' WHERE id = ?").bind(t.id).run();
		await lapseFollowUps(db, '2026-11-30', TZ);
		expect(await getTask(db, t.id)).toMatchObject({ hold: 0, follow_up: null });
	});
});

describe('backup and export', () => {
	it('export holds every table but no passcode secrets or passkeys', async () => {
		const db = testDb();
		await db.prepare("INSERT INTO settings (id, passcode_hash, passcode_salt) VALUES (1, 'h', 's')").run();
		await createTask(db, { title: 'x' });
		const all = await exportAll(db);
		expect(all.tasks).toHaveLength(1);
		expect(JSON.stringify(all)).not.toContain('passcode_hash');
		expect(all).not.toHaveProperty('passkeys');
	});
	it('weekly backups keep the newest 8', async () => {
		const db = testDb();
		const kv = testKv();
		for (let i = 0; i < 10; i++) await writeBackup({ DB: db, KV: kv }, new Date(Date.UTC(2026, 9, 1 + i * 7)));
		const keys = (await kv.list({ prefix: 'backup:' })).keys.map((k) => k.name);
		expect(keys).toHaveLength(8);
		expect(keys[0]).toBe('backup:2026-10-15');
	});
});

describe('cron, every 15 minutes', () => {
	const ticks = function* (fromIso: string, hours: number) {
		for (let t = new Date(fromIso).getTime(), end = t + hours * 3_600_000; t < end; t += 15 * 60_000) yield new Date(t);
	};
	it('does the nightly work once a day in a half-hour timezone', async () => {
		const db = testDb();
		await db.prepare('INSERT OR IGNORE INTO settings (id) VALUES (1)').run();
		await db.prepare("UPDATE settings SET timezone = 'Asia/Kolkata' WHERE id = 1").run();
		const env = { DB: db, KV: testKv(), AI: fakeAi(goodLearnings) };
		for (const now of ticks('2026-11-29T18:30:00Z', 24)) await runScheduled(env, now); // a whole IST day from 00:00
		expect((await db.prepare('SELECT date FROM reflections').all()).results).toEqual([{ date: '2026-11-29' }]);
		expect((await db.prepare("SELECT key FROM sent WHERE key LIKE 'nightly:%'").all()).results).toEqual([{ key: 'nightly:2026-11-30' }]);
	});
	it('still does the nightly work on a day the clocks skip 03:00 (Helsinki, spring)', async () => {
		const db = testDb();
		await db.prepare('INSERT OR IGNORE INTO settings (id) VALUES (1)').run();
		await db.prepare("UPDATE settings SET timezone = 'Europe/Helsinki' WHERE id = 1").run();
		const kv = testKv();
		const env = { DB: db, KV: kv, AI: fakeAi(goodLearnings) };
		// Sunday 2027-03-28: 03:00 EET jumps straight to 04:00 EEST.
		for (const now of ticks('2027-03-27T22:00:00Z', 24)) await runScheduled(env, now);
		expect(await db.prepare("SELECT date FROM reflections WHERE date = '2027-03-27'").first()).not.toBeNull();
		expect((await kv.list({ prefix: 'backup:' })).keys).toHaveLength(1); // the Sunday backup
	});
	it('a failing nightly step never stops the hourly work', async () => {
		const db = testDb();
		const base = testKv();
		const kv = { ...base, put: async (k: string, v: string) => (k.startsWith('backup:') ? Promise.reject(new Error('KV down')) : base.put(k, v)) } as KVNamespace;
		const now = new Date('2026-11-28T19:00:00Z'); // Sunday 03:00 SGT: backup night
		const { capture } = await createCapture(db, { client_id: 'c1-wait', raw_input: 'call mum', source: 'text' }, TZ, now);
		await db.prepare("UPDATE captures SET status = 'waiting' WHERE id = ?").bind(capture.id).run();
		await runHourly({ DB: db, KV: kv, AI: fakeAi({ summary: 'x', entry_type: 'other', items: [], clarifying_question: null }) }, now);
		expect((await db.prepare('SELECT status FROM captures').first<{ status: string }>())!.status).toBe('filed');
	});
	it('forgets sent-reminder keys after two months', async () => {
		const db = testDb();
		await db.prepare("INSERT INTO sent (key, sent_at) VALUES ('morning:2026-09-01', '2026-09-01T00:00:00.000Z'), ('morning:2026-11-29', '2026-11-29T00:00:00.000Z')").run();
		await runHourly({ DB: db, KV: testKv(), AI: fakeAi(goodLearnings) }, new Date('2026-11-29T19:00:00Z'));
		const keys = (await db.prepare("SELECT key FROM sent WHERE key LIKE 'morning:%'").all<{ key: string }>()).results.map((r) => r.key);
		expect(keys).toEqual(['morning:2026-11-29']);
	});
});
