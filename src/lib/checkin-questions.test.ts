import { describe, expect, it } from 'vitest';
import { checkinBlocks } from './checkin-questions';

describe('checkinBlocks', () => {
	it('splits a check-in page into question headings and answers', () => {
		expect(checkinBlocks('How did today go?\nLong but ok.\n\nWhat went well?\nRan 5k.\nFelt good.')).toEqual([
			{ question: 'How did today go?', text: 'Long but ok.' },
			{ question: 'What went well?', text: 'Ran 5k.\nFelt good.' }
		]);
	});
	it('a paragraph that is not a known question stays plain text', () => {
		expect(checkinBlocks('Just some words.')).toEqual([{ question: null, text: 'Just some words.' }]);
	});
});
