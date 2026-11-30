// The evening check-in (owner's decision, 2026-11-30; amends senate D14).
// Hand-written and fixed: no AI writes or picks these questions.
export const CHECKIN_QUESTIONS: { id: string; text: string; hint: string; optional?: boolean }[] = [
	{ id: 'day', text: 'How did today go?', hint: 'What happened, in your own words.' },
	{ id: 'well', text: 'What went well?', hint: 'Big or small. It counts.' },
	{ id: 'missed', text: "What didn't get done, or didn't go to plan?", hint: 'No judgement. Just notice it.' },
	{ id: 'differently', text: 'What would you do differently tomorrow?', hint: 'One small change is enough.' },
	{ id: 'grateful', text: 'What are you grateful for?', hint: 'A person, a moment, a thing.' },
	{ id: 'else', text: 'Anything else on your mind?', hint: 'Let it out, or leave it.', optional: true }
];

const QUESTION_TEXTS = new Set(CHECKIN_QUESTIONS.map((q) => q.text));

/** A check-in page as question headings and the owner's answers, for display. */
export function checkinBlocks(body: string): { question: string | null; text: string }[] {
	return body.split(/\n\s*\n/).map((block) => {
		const [first, ...rest] = block.split('\n');
		return QUESTION_TEXTS.has(first.trim()) ? { question: first.trim(), text: rest.join('\n').trim() } : { question: null, text: block.trim() };
	});
}
