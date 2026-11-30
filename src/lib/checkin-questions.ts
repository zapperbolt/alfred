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
