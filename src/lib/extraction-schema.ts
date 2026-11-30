// JSON schema for the sorting step, carried over from the old Alfred
// (ios/Alfred/ExtractionSchema.json at 5786930). Changes (senate D1):
// `journal` is no longer a kind (the journal page is the owner's own words,
// written by code), and `entry_type` labels that page.

const nullable = (t: object) => ({ anyOf: [t, { type: 'null' }] });

export const EXTRACTION_SCHEMA = {
	type: 'object',
	properties: {
		summary: { type: 'string', description: 'One or two plain sentences saying what Alfred noticed. Address the user as "you".' },
		entry_type: { type: 'string', enum: ['reflection', 'event', 'gratitude', 'win', 'struggle', 'other'] },
		items: {
			type: 'array',
			items: {
				type: 'object',
				properties: {
					kind: { type: 'string', enum: ['task', 'goal', 'habit', 'habit_checkin', 'event', 'person_note', 'idea', 'memory', 'note'] },
					title: { type: 'string', description: "Short, in the user's own words." },
					details: { type: 'string' },
					intent: { type: 'string', enum: ['commitment', 'passing_thought', 'observation', 'reflection', 'reference'] },
					due_date: nullable({ type: 'string', description: 'YYYY-MM-DD' }),
					time: nullable({ type: 'string', description: 'HH:MM, events only' }),
					person: nullable({ type: 'string' }),
					amount: nullable({ type: 'number' }),
					unit: nullable({ type: 'string' }),
					priority: nullable({ type: 'string', enum: ['high', 'medium', 'low'] }),
					project: nullable({ type: 'string' }),
					horizon: nullable({ type: 'string', enum: ['short_term', 'long_term'] }),
					frequency: nullable({ type: 'string' }),
					entry_date: nullable({ type: 'string', description: 'YYYY-MM-DD' }),
					tags: { type: 'array', items: { type: 'string' } },
					related_goal_id: nullable({ type: 'string' }),
					related_habit_id: nullable({ type: 'string' }),
					duplicate_of_id: nullable({ type: 'string' })
				},
				required: ['kind', 'title', 'details', 'intent', 'due_date', 'time', 'person', 'amount', 'unit', 'priority', 'project', 'horizon', 'frequency', 'entry_date', 'tags', 'related_goal_id', 'related_habit_id', 'duplicate_of_id']
			}
		},
		clarifying_question: nullable({ type: 'string' })
	},
	required: ['summary', 'entry_type', 'items', 'clarifying_question']
} as const;
