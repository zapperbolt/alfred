import { describe, expect, it } from 'vitest';
import { getSettings, newId, updateSettings } from './db';
import { testDb } from './testdb';

describe('settings', () => {
	it('fresh database has Singapore timezone and epoch 1', async () => {
		const db = testDb();
		const s = await getSettings(db);
		expect(s.timezone).toBe('Asia/Singapore');
		expect(s.session_epoch).toBe(1);
		expect(s.passcode_hash).toBeNull();
	});
	it('updateSettings persists', async () => {
		const db = testDb();
		await updateSettings(db, { timezone: 'Europe/London' });
		expect((await getSettings(db)).timezone).toBe('Europe/London');
	});
	it('newId is a uuid', () => {
		expect(newId()).toMatch(/^[0-9a-f-]{36}$/);
	});
});

describe('test shim batch is atomic like D1', () => {
	it('rolls back every statement when one fails', async () => {
		const db = testDb();
		const ins = (id: string, cid: string) =>
			db
				.prepare("INSERT INTO captures (id, client_id, raw_input, source, status, created_at) VALUES (?, ?, 'x', 'text', 'processing', '2026-11-30T00:00:00Z')")
				.bind(id, cid);
		await expect(db.batch([ins('a', 'c1'), ins('b', 'c1')])).rejects.toThrow();
		const n = await db.prepare('SELECT COUNT(*) AS n FROM captures').first<{ n: number }>();
		expect(n?.n).toBe(0);
	});
});
