// The app's navigation, from one list (coach senate D24): the phone's tab bar,
// the desktop side menu and which tab a page belongs to all come from here.
import type { IconName } from '$lib/components/ui/Icon.svelte';

export const TABS: { href: string; label: string; icon: IconName }[] = [
	{ href: '/', label: 'Today', icon: 'sun' },
	{ href: '/tasks', label: 'Tasks', icon: 'check' },
	{ href: '/journal', label: 'Journal', icon: 'book' },
	{ href: '/progress', label: 'Progress', icon: 'trend' },
	{ href: '/more', label: 'More', icon: 'grid' }
];

/** Pages that live under a tab without being its own. */
const UNDER: Record<string, string[]> = {
	'/progress': ['/reviews', '/timeline', '/ask'],
	'/more': ['/habits', '/calendar', '/goals', '/people', '/notes', '/inbox', '/settings']
};

/** Desktop has room for the places you go most, so they sit in the side menu too. */
export const SIDE: { href: string; label: string }[] = [
	...TABS.slice(0, 4),
	{ href: '/calendar', label: 'Calendar' },
	{ href: '/habits', label: 'Habits' },
	{ href: '/goals', label: 'Goals' },
	{ href: '/notes', label: 'Notes' },
	{ href: '/people', label: 'People' },
	{ href: '/settings', label: 'Settings' }
];

const within = (path: string, base: string) => path === base || path.startsWith(`${base}/`);

/** The tab a page belongs to. */
export function tabFor(path: string): string {
	if (path === '/') return '/';
	for (const t of TABS) {
		if (t.href === '/') continue;
		if (within(path, t.href) || (UNDER[t.href] ?? []).some((p) => within(path, p))) return t.href;
	}
	return '/';
}

/** The side menu lights the exact place, not its tab. */
export const sideActive = (path: string, href: string) => (href === '/' ? path === '/' : within(path, href) || (href === '/progress' && tabFor(path) === '/progress'));

/** The floating mic steps aside where the screen needs its bottom edge (the day's hours). */
export const showMic = (path: string) => !within(path, '/calendar');
