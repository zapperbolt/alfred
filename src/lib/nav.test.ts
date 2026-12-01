import { describe, expect, it } from 'vitest';
import { SIDE, TABS, showMic, tabFor } from './nav';

describe('navigation from one list (coach senate D24)', () => {
	it('five tabs, and the desktop side menu holds all of them plus Calendar and Settings', () => {
		expect(TABS.map((t) => t.label)).toEqual(['Today', 'Tasks', 'Journal', 'Progress', 'More']);
		for (const t of TABS.slice(0, 4)) expect(SIDE.map((s) => s.href)).toContain(t.href);
		for (const href of ['/calendar', '/settings', '/habits', '/goals']) expect(SIDE.map((s) => s.href)).toContain(href);
	});
	it('every page lights the right tab', () => {
		const cases: [string, string][] = [
			['/', '/'],
			['/tasks', '/tasks'],
			['/journal/abc', '/journal'],
			['/progress', '/progress'],
			['/reviews/2026-W48', '/progress'],
			['/ask', '/progress'],
			['/timeline', '/progress'],
			['/habits', '/more'],
			['/calendar', '/more'],
			['/goals/x', '/more'],
			['/inbox', '/more'],
			['/settings', '/more']
		];
		for (const [path, tab] of cases) expect(tabFor(path), path).toBe(tab);
	});
	it('the mic steps aside on the day schedule (D22) and stays everywhere else', () => {
		expect(showMic('/calendar')).toBe(false);
		expect(showMic('/')).toBe(true);
		expect(showMic('/journal')).toBe(true);
	});
});
