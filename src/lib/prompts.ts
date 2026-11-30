// Hand-written prompts (senate D14): no AI picks or writes them. One a day,
// the same all day, so the question can sit with you.

export const MORNING_PROMPTS = [
	'What is the one thing that would make today feel well spent?',
	'What do you want to carry into today, and what can you leave behind?',
	'Where do you want your attention to go today?',
	'What would the calmest version of you do first?',
	'What is one small promise you can keep to yourself today?',
	'What are you looking forward to, even a little?',
	'What would be enough for today?',
	'Who could you be gentle with today, including yourself?',
	'What is asking for your attention that you keep putting off?',
	'How do you want to feel at the end of today?',
	'What is one thing you can do slowly today?',
	'What matters today that will still matter next week?',
	'What did you dream about, or wake up thinking about?',
	'What is one thing you can say no to today?',
	'Where can you make a little space today?',
	'What is the first step, the very smallest one?',
	'What would you like to notice today?',
	'What are you grateful for before the day begins?',
	'What would make today a little lighter?',
	'Which part of today will need the most patience?',
	'What do you need today, honestly?',
	'If today went quietly well, what would that look like?',
	'What would you like to begin, even imperfectly?',
	'What is something you can do today that your future self will thank you for?',
	'What can wait until tomorrow?',
	'What would it mean to show up for yourself today?',
	'Where do you feel tension this morning, and why?',
	'What is one kind thing you could do today?',
	'What would you try if you were not afraid of doing it badly?',
	'What is the one conversation that would help today?',
	'How rested do you feel, and what does that ask of today?',
	'What is your intention for the next few hours?'
];

export const EVENING_PROMPTS = [
	'What felt heavy today, and what felt light?',
	'Where did you show up for yourself, even a little?',
	'What did today teach you?',
	'What are you still carrying from today that you could set down?',
	'What moment from today do you want to remember?',
	'What surprised you today?',
	'What are you grateful for tonight?',
	'Where did you feel most like yourself today?',
	'What would you do differently, gently, if you lived today again?',
	'Who made today better, and did they know it?',
	'What did you avoid today, and what was underneath it?',
	'What drained you today, and what gave you energy?',
	'What did you notice today that you usually miss?',
	'What small thing went right?',
	'How did you treat yourself today?',
	'What is on your mind as the day ends?',
	'What did you do today that took a little courage?',
	'What are you proud of, however small?',
	'What would you like to forgive yourself for today?',
	'When did time feel slow today, and when did it rush?',
	'What do you need to let go of before sleep?',
	'What felt true today?',
	'Where did you feel peace today, even briefly?',
	'What did your body tell you today?',
	'What is one thing you learned about yourself this week?',
	'What did you give today, and what did you receive?',
	'Was there a moment you wanted to run from? What happened next?',
	'What is a question you are sitting with tonight?',
	'What made you smile today?',
	'If today were a chapter, what would it be called?',
	'What is one thing tomorrow-you should know?',
	'What deserves a quiet thank you tonight?'
];

export const WEEK_QUESTIONS = [
	'Looking back at your own words, what do you notice?',
	'What would you like more of next week?',
	'What would you like less of next week?',
	'Which of these moments do you want to remember?',
	'What kept coming up this week?',
	'What is one thing you want to carry into next week?',
	'Where were you kind to yourself this week?',
	'What did this week ask of you?'
];

function hash(s: string): number {
	let h = 2166136261;
	for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
	return h >>> 0;
}

/** The same prompt all day for a date. */
export function promptFor(mode: 'morning' | 'evening', date: string): string {
	const list = mode === 'morning' ? MORNING_PROMPTS : EVENING_PROMPTS;
	return list[hash(`${mode}:${date}`) % list.length];
}

export function weekQuestionFor(weekStartDate: string): string {
	return WEEK_QUESTIONS[hash(`week:${weekStartDate}`) % WEEK_QUESTIONS.length];
}
