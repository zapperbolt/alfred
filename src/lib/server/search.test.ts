import { describe, expect, it } from 'vitest';
import { indexStmt, search, unindexStmt } from './search';
import { testDb } from './testdb';

describe('search index', () => {
	it('finds an indexed record, with stemming', async () => {
		const db = testDb();
		await db.batch(indexStmt(db, 'task', 't1', 'Book dentist', 'call before Friday', null));
		const hits = await search(db, 'dentist');
		expect(hits).toHaveLength(1);
		expect(hits[0]).toMatchObject({ kind: 'task', ref_id: 't1', title: 'Book dentist' });
		expect(await search(db, 'dentists')).toHaveLength(1);
	});
	it('re-indexing replaces, unindexing removes', async () => {
		const db = testDb();
		await db.batch(indexStmt(db, 'task', 't1', 'Book dentist', '', null));
		await db.batch(indexStmt(db, 'task', 't1', 'Book physio', '', null));
		expect(await search(db, 'dentist')).toHaveLength(0);
		expect(await search(db, 'physio')).toHaveLength(1);
		await db.batch([unindexStmt(db, 'task', 't1')]);
		expect(await search(db, 'physio')).toEqual([]);
	});
	it('odd user input never throws', async () => {
		const db = testDb();
		expect(await search(db, '"unbalanced')).toEqual([]);
		expect(await search(db, '   ')).toEqual([]);
		expect(await search(db, 'AND OR NOT *')).toEqual([]);
	});
});
