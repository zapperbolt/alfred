import { describe, expect, it } from 'vitest';
import { saveCheckin } from './checkin';
import { createEvent } from './records/events';
import { createTask, updateTask } from './records/tasks';
import { runReminders } from './reminders';
import type { PushMessage } from './push';
import { testDb } from './testdb';

const TZ = 'Asia/Singapore'; // UTC+8. Defaults: morning 7, evening 21.
const at = (local: string) => new Date(new Date(`${local}:00+08:00`).toISOString());

async function run(db: D1Database, now: Date) {
	const sent: PushMessage[] = [];
	await runReminders(db, now, async (m) => void sent.push(m));
	return sent;
}

describe('reminders', () => {
	it('sends the morning overview once, at the morning hour', async () => {
		const db = testDb();
		await createTask(db, { title: 'Essay', due_date: '2026-11-30' });
		await createEvent(db, { title: 'Dentist', date: '2026-11-30', time: '09:30' });
		expect(await run(db, at('2026-11-30T06:50'))).toEqual([]);
		const [m] = await run(db, at('2026-11-30T07:05'));
		expect(m.title).toBe('Good morning');
		expect(m.body).toContain('Dentist 09:30');
		expect(m.body).toContain('1 task');
		// Opens the morning overview, not Today.
		expect(m.url).toBe('/morning');
		expect(await run(db, at('2026-11-30T07:20'))).toEqual([]);
	});
	it('sends the evening check-in unless it is already done, with tomorrow', async () => {
		const db = testDb();
		await createEvent(db, { title: 'Exam', date: '2026-12-01', kind: 'exam' });
		const [m] = await run(db, at('2026-11-30T21:00'));
		expect(m).toMatchObject({ url: '/?checkin=1' });
		expect(m.body).toContain('Tomorrow: Exam');
		const db2 = testDb();
		await saveCheckin(db2, { date: '2026-11-30', answers: { day: 'fine' } }, TZ, at('2026-11-30T20:00'));
		expect(await run(db2, at('2026-11-30T21:00'))).toEqual([]);
	});
	it('reminds of a timed event within the hour, once', async () => {
		const db = testDb();
		await createEvent(db, { title: 'Dinner', date: '2026-11-30', time: '19:00' });
		expect(await run(db, at('2026-11-30T17:45'))).toEqual([]);
		const [m] = await run(db, at('2026-11-30T18:15'));
		expect(m.body).toContain('Dinner at 19:00');
		expect(await run(db, at('2026-11-30T18:30'))).toEqual([]);
	});
	it('sends at most one nudge a day, early afternoon', async () => {
		const db = testDb();
		const old = new Date('2026-11-01T00:00:00Z');
		for (const title of ['Call bank', 'Fix bike']) {
			const t = await createTask(db, { title, due_date: '2026-11-20' }, old);
			for (const d of ['2026-11-21', '2026-11-22', '2026-11-23']) await updateTask(db, t.id, { due_date: d });
		}
		expect(await run(db, at('2026-11-30T13:05'))).toHaveLength(1);
		expect(await run(db, at('2026-11-30T13:20'))).toEqual([]);
	});
	it('does nothing when the owner turned reminders off', async () => {
		const db = testDb();
		await db.prepare('INSERT OR IGNORE INTO settings (id) VALUES (1)').run();
		await db.prepare('UPDATE settings SET morning_hour = -1, evening_hour = -1').run();
		expect(await run(db, at('2026-11-30T07:05'))).toEqual([]);
		expect(await run(db, at('2026-11-30T21:05'))).toEqual([]);
	});
});

describe('reminders, edge cases', () => {
	const setTz = (db: D1Database, tz: string, extra = '') => db.prepare(`UPDATE settings SET timezone = ?${extra} WHERE id = 1`).bind(tz).run();
	it('an evening hour before 18:00 still skips a check-in that is already done', async () => {
		const db = testDb();
		await db.prepare('INSERT OR IGNORE INTO settings (id) VALUES (1)').run();
		await db.prepare('UPDATE settings SET evening_hour = 17').run();
		await saveCheckin(db, { date: '2026-11-30', answers: { day: 'fine' } }, TZ, at('2026-11-30T16:30'));
		expect(await run(db, at('2026-11-30T17:05'))).toEqual([]);
	});
	it('reminds of an event just after midnight from the evening before', async () => {
		const db = testDb();
		await createEvent(db, { title: 'Flight', date: '2026-12-01', time: '00:30' });
		const [m] = await run(db, at('2026-11-30T23:45'));
		expect(m?.body).toContain('Flight at 00:30');
		expect(await run(db, at('2026-12-01T00:00'))).toEqual([]);
	});
	it('one failing reminder never stops the others', async () => {
		const db = testDb();
		await createEvent(db, { title: 'Dentist', date: '2026-11-30', time: '07:30' });
		const sent: PushMessage[] = [];
		await runReminders(db, at('2026-11-30T07:05'), async (m) => {
			if (m.tag === 'morning') throw new Error('push service down');
			sent.push(m);
		});
		expect(sent.map((m) => m.title)).toEqual(['Dentist']);
	});
	it('works in a half-hour timezone: the morning overview at 07:00 India time', async () => {
		const db = testDb();
		await db.prepare('INSERT OR IGNORE INTO settings (id) VALUES (1)').run();
		await setTz(db, 'Asia/Kolkata');
		expect(await run(db, new Date('2026-11-30T01:15:00Z'))).toEqual([]); // 06:45 IST
		expect((await run(db, new Date('2026-11-30T01:30:00Z')))[0]?.title).toBe('Good morning'); // 07:00 IST
		expect(await run(db, new Date('2026-11-30T01:45:00Z'))).toEqual([]);
	});
	it('a nudge already sent this week is not used up when the day has had its nudge', async () => {
		const db = testDb();
		const old = new Date('2026-11-01T00:00:00Z');
		const t = await createTask(db, { title: 'Call bank', due_date: '2026-11-20' }, old);
		for (const d of ['2026-11-21', '2026-11-22', '2026-11-23']) await updateTask(db, t.id, { due_date: d });
		await db.prepare("INSERT INTO sent (key, sent_at) VALUES ('nudge-day:2026-11-30', 'x')").run();
		expect(await run(db, at('2026-11-30T13:05'))).toEqual([]);
		// Tomorrow the same nudge can still go out: it was never sent.
		expect(await run(db, at('2026-12-01T13:05'))).toHaveLength(1);
	});
});
