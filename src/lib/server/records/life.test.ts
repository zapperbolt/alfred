import { describe, expect, it } from 'vitest';
import { testDb } from '../testdb';
import { createEvent, eventsBetween, occurrences } from './events';
import { createNote, listNotes, updateNote } from './notes';
import { addPersonNote, createPerson, findOrCreatePerson, getPerson, listPeople, updatePerson } from './people';

const NOW = new Date('2026-11-30T01:15:00Z');

describe('occurrences', () => {
	it('a one-off event happens once, inside the range', () => {
		expect(occurrences({ date: '2026-12-04', yearly: 0 }, '2026-12-01', '2026-12-31')).toEqual(['2026-12-04']);
		expect(occurrences({ date: '2027-01-04', yearly: 0 }, '2026-12-01', '2026-12-31')).toEqual([]);
	});
	it('a yearly event repeats every year from its first date', () => {
		expect(occurrences({ date: '1999-03-12', yearly: 1 }, '2026-01-01', '2027-12-31')).toEqual(['2026-03-12', '2027-03-12']);
		expect(occurrences({ date: '2030-03-12', yearly: 1 }, '2026-01-01', '2027-12-31')).toEqual([]);
	});
	it('29 February falls on the 28th in other years', () => {
		expect(occurrences({ date: '2004-02-29', yearly: 1 }, '2026-02-01', '2026-03-01')).toEqual(['2026-02-28']);
	});
});

describe('events', () => {
	it('lists events and birthdays in a range, by date then time', async () => {
		const db = testDb();
		const p = await createPerson(db, { name: 'Priya', birthday: '2001-12-03' }, NOW);
		await createEvent(db, { title: 'Dinner', date: '2026-12-03', time: '19:00', person_id: p.id }, NOW);
		await createEvent(db, { title: 'Dentist', date: '2026-12-03', time: '09:30' }, NOW);
		await createEvent(db, { title: 'Later', date: '2027-02-01' }, NOW);
		const list = await eventsBetween(db, '2026-12-01', '2026-12-31');
		expect(list.map((e) => [e.date, e.title, e.time])).toEqual([
			['2026-12-03', "Priya's birthday", null],
			['2026-12-03', 'Dentist', '09:30'],
			['2026-12-03', 'Dinner', '19:00']
		]);
		expect(list[2].person_name).toBe('Priya');
		expect(list[0]).toMatchObject({ kind: 'birthday', person_id: p.id, age: 25 });
	});
	it('refuses a bad date or time', async () => {
		const db = testDb();
		await expect(createEvent(db, { title: 'x', date: '2026-02-30' }, NOW)).rejects.toThrow();
		await expect(createEvent(db, { title: 'x', date: '2026-02-03', time: '25:00' }, NOW)).rejects.toThrow();
		await expect(createEvent(db, { title: 'x', date: '2026-02-03', kind: 'party' as never }, NOW)).rejects.toThrow();
	});
});

describe('people', () => {
	it('finds a person by name in any case, or adds them once', async () => {
		const db = testDb();
		const a = await findOrCreatePerson(db, 'priya', NOW);
		const b = await findOrCreatePerson(db, 'Priya ', NOW);
		expect(b.id).toBe(a.id);
		expect((await listPeople(db, '2026-11-30')).length).toBe(1);
	});
	it('keeps dated things to remember, newest last', async () => {
		const db = testDb();
		const p = await createPerson(db, { name: 'Sam' }, NOW);
		await addPersonNote(db, p.id, 'Loves matcha', '2026-11-29');
		await addPersonNote(db, p.id, 'Interview on Friday', '2026-11-30');
		expect((await getPerson(db, p.id, '2026-11-30'))!.notes).toBe('29 Nov: Loves matcha\n30 Nov: Interview on Friday');
	});
	it('says when it has been too long since you caught up, and when a birthday is near', async () => {
		const db = testDb();
		const p = await createPerson(db, { name: 'Mum', birthday: '1970-12-02', contact_every_days: 7, last_contact: '2026-11-20' }, NOW);
		const [row] = await listPeople(db, '2026-11-30');
		expect(row).toMatchObject({ daysSinceContact: 10, overdue: true, birthdayIn: 2 });
		await updatePerson(db, p.id, { last_contact: '2026-11-30' });
		expect((await listPeople(db, '2026-11-30'))[0].overdue).toBe(false);
	});
	it('accepts a birthday without a year', async () => {
		const db = testDb();
		await createPerson(db, { name: 'Jo', birthday: '--03-12' }, NOW);
		expect((await eventsBetween(db, '2027-03-01', '2027-03-31'))[0]).toMatchObject({ title: "Jo's birthday", date: '2027-03-12', age: null });
		await expect(createPerson(db, { name: 'x', birthday: '12/03' }, NOW)).rejects.toThrow();
	});
});

describe('new note kinds', () => {
	it('a decision carries a date to look back on, and its outcome', async () => {
		const db = testDb();
		const n = await createNote(db, { title: 'Take the gap year', type: 'decision', revisit_date: '2027-06-01', details: 'Why: …' }, NOW);
		await updateNote(db, n.id, { outcome: 'It was right.' });
		expect((await listNotes(db, { type: 'decision' }))[0]).toMatchObject({ revisit_date: '2027-06-01', outcome: 'It was right.' });
	});
	it('bucket list and learning items have a status; links need a real web address', async () => {
		const db = testDb();
		expect(await createNote(db, { title: 'See Japan', type: 'bucket' }, NOW)).toMatchObject({ status: 'want' });
		expect(await createNote(db, { title: 'Atomic Habits', type: 'learning', status: 'doing' }, NOW)).toMatchObject({ status: 'doing' });
		expect(await createNote(db, { title: 'Article', type: 'link', url: 'https://example.com/a' }, NOW)).toMatchObject({ url: 'https://example.com/a' });
		await expect(createNote(db, { title: 'x', type: 'link', url: 'javascript:alert(1)' }, NOW)).rejects.toThrow();
	});
});

describe('people and events, empty values and links', () => {
	it('an empty birthday, last catch-up or contact rhythm clears it', async () => {
		const db = testDb();
		const p = await createPerson(db, { name: 'Sam', birthday: '1990-05-01', last_contact: '2026-11-01', contact_every_days: 7 }, NOW);
		expect(await updatePerson(db, p.id, { birthday: '', last_contact: '', contact_every_days: '' as never })).toMatchObject({ birthday: null, last_contact: null, contact_every_days: null });
	});
	it('an event must point at a real person', async () => {
		const db = testDb();
		await expect(createEvent(db, { title: 'Dinner', date: '2026-12-01', person_id: 'nobody' }, NOW)).rejects.toThrow(/person/);
	});
});
