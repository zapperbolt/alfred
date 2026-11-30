import { describe, expect, it } from 'vitest';
import { indexStmt } from '../search';
import { testDb } from '../testdb';
import { relatedPages } from './journal';

async function page(db: D1Database, id: string, date: string, body: string) {
	await db.batch([
		db.prepare('INSERT INTO journal (id, date, title, body, created_at) VALUES (?, ?, ?, ?, ?)').bind(id, date, body.slice(0, 20), body, `${date}T10:00:00Z`),
		...indexStmt(db, 'journal', id, body.slice(0, 20), body, date)
	]);
}

describe('relatedPages', () => {
	it('finds earlier pages about the same things, not itself or later ones', async () => {
		const db = testDb();
		await page(db, 'a', '2026-10-01', 'Worried about my chemistry exam and revision again');
		await page(db, 'b', '2026-10-20', 'Had pasta with friends, lovely evening');
		await page(db, 'c', '2026-11-30', 'The chemistry exam is close and my revision is behind');
		await page(db, 'd', '2026-12-05', 'chemistry exam revision went fine');
		expect((await relatedPages(db, 'c')).map((p) => p.id)).toEqual(['a']);
	});
	it('returns nothing for a page with no words worth matching', async () => {
		const db = testDb();
		await page(db, 'x', '2026-11-30', 'ok so and the');
		expect(await relatedPages(db, 'x')).toEqual([]);
	});
});
