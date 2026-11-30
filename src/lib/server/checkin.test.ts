import { describe, expect, it } from 'vitest';
import { CHECKIN_QUESTIONS } from '$lib/checkin-questions';
import { checkinStatus, composeCheckin, lastNightDifferently, saveCheckin } from './checkin';
import { journalFor } from './captures';
import { intentionFor } from './rituals';
import { testDb } from './testdb';

const TZ = 'Asia/Singapore';
const at = (sgt: string) => new Date(new Date(`${sgt}+08:00`).toISOString());

describe('composeCheckin', () => {
	it('keeps question order and leaves out blank answers', () => {
		const raw = composeCheckin({ grateful: 'my sister', day: 'long but ok', well: '  ' });
		expect(raw).toBe('How did today go?\nlong but ok\n\nWhat are you grateful for?\nmy sister');
	});
	it('has the owner’s questions', () => {
		expect(CHECKIN_QUESTIONS.map((q) => q.id)).toEqual(['day', 'well', 'missed', 'differently', 'grateful', 'else']);
	});
});

describe('checkinStatus', () => {
	it('is due from 18:00 until 03:59, then done once saved', async () => {
		const db = testDb();
		expect(await checkinStatus(db, TZ, at('2026-11-30T17:59:00'))).toBe('not_yet');
		expect(await checkinStatus(db, TZ, at('2026-11-30T18:00:00'))).toBe('due');
		expect(await checkinStatus(db, TZ, at('2026-12-01T01:00:00'))).toBe('due');
		await saveCheckin(db, { date: '2026-11-30', answers: { day: 'fine' } }, TZ, at('2026-11-30T21:00:00'));
		expect(await checkinStatus(db, TZ, at('2026-12-01T01:00:00'))).toBe('done');
		expect(await checkinStatus(db, TZ, at('2026-12-01T18:30:00'))).toBe('due'); // a new evening
	});
});

describe('saveCheckin', () => {
	it('a double save makes one page, tagged and dated for the evening', async () => {
		const db = testDb();
		const input = { date: '2026-11-30', answers: { day: 'long', well: 'ran 5k' }, mood: 4 };
		const a = await saveCheckin(db, input, TZ, at('2026-12-01T00:10:00'));
		const b = await saveCheckin(db, input, TZ, at('2026-12-01T00:10:05'));
		expect(b.captureId).toBe(a.captureId);
		expect(b.created).toBe(false);
		expect((await db.prepare('SELECT COUNT(*) AS n FROM journal').first<{ n: number }>())!.n).toBe(1);
		const page = (await journalFor(db, a.captureId!))!;
		expect(page.date).toBe('2026-11-30');
		expect(JSON.parse(page.tags)).toContain('checkin');
		expect(page.mood).toBe(4);
		expect(page.body).toContain('What went well?');
	});
	it('all skipped: no empty page, but tomorrow’s one thing is kept for the next day', async () => {
		const db = testDb();
		const r = await saveCheckin(db, { date: '2026-11-30', answers: { day: ' ' }, mood: 3, tomorrow: 'call mum' }, TZ, at('2026-11-30T22:00:00'));
		expect(r.captureId).toBeNull();
		expect((await db.prepare("SELECT COUNT(*) AS n FROM journal WHERE type != 'intention'").first<{ n: number }>())!.n).toBe(0);
		expect((await intentionFor(db, '2026-12-01'))!.body).toBe('Call mum.');
		expect(await intentionFor(db, '2026-11-30')).toBeNull();
	});
	it('records whether this morning’s one thing happened', async () => {
		const db = testDb();
		await db.prepare("INSERT INTO journal (id, date, title, body, type, created_at) VALUES ('i', '2026-11-30', 'One thing', 'Finish report.', 'intention', 'x')").run();
		await saveCheckin(db, { date: '2026-11-30', answers: {}, oneThing: 'partly' }, TZ, at('2026-11-30T22:00:00'));
		expect(JSON.parse((await intentionFor(db, '2026-11-30'))!.tags)).toContain('one-thing:partly');
	});
});

describe('lastNightDifferently', () => {
	it('quotes yesterday’s "do differently" answer', async () => {
		const db = testDb();
		const r = await saveCheckin(db, { date: '2026-11-30', answers: { day: 'ok', differently: 'sleep before midnight' } }, TZ, at('2026-11-30T22:00:00'));
		const q = await lastNightDifferently(db, '2026-12-01');
		expect(q).toEqual({ text: 'sleep before midnight', journal_id: (await journalFor(db, r.captureId!))!.id });
		expect(await lastNightDifferently(db, '2026-12-02')).toBeNull();
	});
});
