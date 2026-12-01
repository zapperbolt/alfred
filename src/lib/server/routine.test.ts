import { describe, expect, it } from 'vitest';
import { validateProposal, type ExtractContext } from './extract';

const ctx: ExtractContext = {
	now: 'Monday 2026-11-30 22:40',
	today: '2026-11-30',
	timezone: 'Asia/Singapore',
	tasks: [],
	goals: [],
	habits: [
		{ id: 'g1', name: 'Gym' },
		{ id: 'w1', name: 'Drink 4l of water' }
	]
};
const one = (o: Record<string, unknown>) =>
	validateProposal({ summary: 's', entry_type: 'reflection', items: [{ kind: 'task', title: 'x', intent: 'commitment', ...o }], clarifying_question: null }, ctx)!.items[0];

describe('routines are habits, never tasks', () => {
	it('"wake up on time at 6am" said for tomorrow becomes a daily habit', () => {
		const it_ = one({ title: 'Wake up on time at 6am', due_date: '2026-12-01', intent: 'reflection' });
		expect(it_.kind).toBe('habit');
		expect(it_.frequency).toBe('every day');
		expect(it_.due_date).toBeNull();
	});
	it('"eat properly" becomes a daily habit', () => {
		expect(one({ title: 'Eat properly', due_date: '2026-12-01' }).kind).toBe('habit');
	});
	it('sleeping early, drinking water and meditating are routines too', () => {
		for (const t of ['Sleep before midnight', 'Go to bed early', 'Meditate 10 minutes', 'Stretch', 'Stop scrolling before bed']) expect(one({ title: t }).kind).toBe('habit');
	});
	it('a routine that matches a habit already kept is marked as that habit, not added twice', () => {
		const it_ = one({ title: 'Go to the gym properly', due_date: '2026-12-01' });
		expect(it_.kind).toBe('habit');
		expect(it_.duplicate_of_id).toBe('g1');
		expect(it_.include).toBe(false);
	});
	it('a real one-off is still a task', () => {
		expect(one({ title: 'Email Priya the deck', due_date: '2026-12-03' }).kind).toBe('task');
		expect(one({ title: 'Book the dentist' }).kind).toBe('task');
		expect(one({ title: 'Buy gym shoes' }).kind).toBe('task');
		expect(one({ title: 'Wake-up call with the US team at 7' , due_date: '2026-12-01'}).kind).toBe('task');
	});
});
