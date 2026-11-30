// One table of record kinds for the generic API routes.
import { openHolds, MAX_OPEN_HOLDS } from '../file';
import { createGoal, deleteGoal, updateGoal } from './goals';
import { createHabit, deleteHabit, updateHabit } from './habits';
import { deleteJournal, updateJournalBody, updateJournalFields } from './journal';
import { createNote, deleteNote, updateNote } from './notes';
import { createTask, deleteTask, getTask, updateTask } from './tasks';
import { InvalidInput } from './util';

export { InvalidInput };

type Body = Record<string, unknown>;

export const RECORDS = {
	tasks: {
		create: (db: D1Database, b: Body) => createTask(db, b),
		update: async (db: D1Database, id: string, b: Body) => {
			if (b.hold) {
				const t = await getTask(db, id);
				if (t && !t.hold && (await openHolds(db)) >= MAX_OPEN_HOLDS) throw new InvalidInput("You're already holding 3 — let one go first.");
				b = { ...b, hold: 1 };
			}
			return updateTask(db, id, b);
		},
		remove: deleteTask
	},
	goals: { create: (db: D1Database, b: Body) => createGoal(db, b), update: (db: D1Database, id: string, b: Body) => updateGoal(db, id, b), remove: deleteGoal },
	habits: { create: (db: D1Database, b: Body) => createHabit(db, b), update: (db: D1Database, id: string, b: Body) => updateHabit(db, id, b), remove: deleteHabit },
	notes: { create: (db: D1Database, b: Body) => createNote(db, b), update: (db: D1Database, id: string, b: Body) => updateNote(db, id, b), remove: deleteNote },
	journal: {
		create: null,
		update: async (db: D1Database, id: string, b: Body) => {
			if (typeof b.body === 'string') await updateJournalBody(db, id, b.body);
			const { body: _ignored, ...rest } = b;
			return updateJournalFields(db, id, rest);
		},
		remove: deleteJournal
	}
} as const;

export type RecordKind = keyof typeof RECORDS;
export const isRecordKind = (k: string): k is RecordKind => k in RECORDS;
