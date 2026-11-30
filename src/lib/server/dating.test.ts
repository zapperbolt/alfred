import { describe, expect, it } from 'vitest';
import { createCapture } from './captures';
import { buildUserMessage, type ExtractContext } from './extract';
import { testDb } from './testdb';

const TZ = 'Asia/Singapore';

describe('dating what was said', () => {
	it('tells the AI the date of each of the next seven days, so "by Wednesday" lands right', () => {
		const ctx: ExtractContext = { now: 'Tuesday 2026-12-01 00:15', today: '2026-12-01', timezone: TZ, tasks: [], goals: [], habits: [] };
		const msg = buildUserMessage('buy a gift by wednesday', ctx, []);
		expect(msg).toContain('Wednesday 2026-12-02');
		expect(msg).toContain('Monday 2026-12-07');
		expect(msg).toContain('Tuesday 2026-12-08');
	});
	it('a page written before 4am belongs to the evening before, like the check-in', async () => {
		const db = testDb();
		const late = new Date('2026-11-30T16:15:00Z'); // 00:15 on 1 Dec in Singapore
		await createCapture(db, { client_id: 'a', raw_input: 'cannot sleep', source: 'text' }, TZ, late);
		expect(await db.prepare("SELECT j.date FROM journal j JOIN captures c ON c.id = j.source_capture_id WHERE c.client_id = 'a'").first()).toEqual({ date: '2026-11-30' });
		const morning = new Date('2026-11-30T22:00:00Z'); // 06:00 on 1 Dec
		await createCapture(db, { client_id: 'b', raw_input: 'up early', source: 'text' }, TZ, morning);
		expect(await db.prepare("SELECT j.date FROM journal j JOIN captures c ON c.id = j.source_capture_id WHERE c.client_id = 'b'").first()).toEqual({ date: '2026-12-01' });
	});
});
