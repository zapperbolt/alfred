<script lang="ts">
	import '@fontsource-variable/fraunces';
	import '@fontsource-variable/instrument-sans';
	import '../app.css';
	import { onMount } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import { flushOutbox } from '$lib/client/api';
	import { sheet } from '$lib/client/sheet.svelte';
	import CaptureSheet from '$lib/components/CaptureSheet.svelte';
	import CheckinFlow from '$lib/components/CheckinFlow.svelte';
	import MicButton from '$lib/components/MicButton.svelte';
	import Icon, { type IconName } from '$lib/components/ui/Icon.svelte';
	import { checkin } from '$lib/client/checkin.svelte';

	let { data, children } = $props();
	let online = $state(true);

	const TABS: { href: string; label: string; icon: IconName }[] = [
		{ href: '/', label: 'Today', icon: 'sun' },
		{ href: '/tasks', label: 'Tasks', icon: 'check' },
		{ href: '/habits', label: 'Habits', icon: 'habit' },
		{ href: '/journal', label: 'Journal', icon: 'book' },
		{ href: '/more', label: 'More', icon: 'grid' }
	];
	const SIDE = [
		...TABS.slice(0, 4),
		{ href: '/calendar', label: 'Calendar' },
		{ href: '/goals', label: 'Goals' },
		{ href: '/people', label: 'People' },
		{ href: '/notes', label: 'Notes' },
		{ href: '/timeline', label: 'Timeline' },
		{ href: '/reviews', label: 'Reviews' },
		{ href: '/patterns', label: 'Patterns' },
		{ href: '/inbox', label: 'Inbox' },
		{ href: '/ask', label: 'Ask' },
		{ href: '/settings', label: 'Settings' }
	];
	const MORE = ['/more', '/calendar', '/goals', '/people', '/notes', '/timeline', '/reviews', '/patterns', '/inbox', '/ask', '/settings'];
	const active = (href: string) =>
		href === '/' ? page.url.pathname === '/' : href === '/more' ? MORE.some((p) => page.url.pathname.startsWith(p)) : page.url.pathname.startsWith(href);

	async function send() {
		if (!navigator.onLine) return;
		const r = await flushOutbox().catch(() => null);
		if (r?.sent.length) void invalidateAll();
	}

	// Send what waited on this device as soon as we are signed in, including straight
	// after a passcode sign-in, which arrives as a client-side navigation.
	$effect(() => {
		if (data.authed) void send();
	});

	onMount(() => {
		online = navigator.onLine;
		const on = () => ((online = true), send());
		const off = () => (online = false);
		const vis = () => document.visibilityState === 'visible' && send();
		window.addEventListener('online', on);
		window.addEventListener('offline', off);
		document.addEventListener('visibilitychange', vis);
		// "/" or ⌘K on a Mac: write something.
		const key = (e: KeyboardEvent) => {
			const typing = e.target instanceof HTMLElement && (e.target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName));
			if (!data.authed || sheet.open) return;
			if ((e.key === 'k' && (e.metaKey || e.ctrlKey)) || (e.key === '/' && !typing)) {
				e.preventDefault();
				sheet.show('type');
			}
		};
		window.addEventListener('keydown', key);
		// Phase 2 reminders open /?sheet=evening; never start recording on their own.
		if (page.url.searchParams.get('sheet') === 'evening') sheet.show('type');
		return () => {
			window.removeEventListener('online', on);
			window.removeEventListener('offline', off);
			document.removeEventListener('visibilitychange', vis);
			window.removeEventListener('keydown', key);
		};
	});
</script>

{#if data.authed}
	<div class="min-h-dvh md:flex">
		<nav class="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col gap-1 overflow-y-auto overscroll-contain border-r border-line px-4 py-12 md:flex" aria-label="Main">
			<a href="/" class="serif mb-6 flex h-10 shrink-0 items-center px-3 text-2xl">Alfred</a>
			{#each SIDE as t (t.href)}
				<a
					href={t.href}
					class="flex h-10 shrink-0 items-center rounded-xl px-3 text-sm transition-colors {active(t.href) ? 'bg-well font-semibold text-ink' : 'text-muted hover:bg-well/60 hover:text-ink'}"
					aria-current={active(t.href) ? 'page' : undefined}>{t.label}</a
				>
			{/each}
		</nav>
		<div class="min-w-0 flex-1">
			{#if !online}
				<p class="bg-well px-5 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2 text-center text-xs text-muted md:pt-2" role="status">Offline. What you say is kept on this device and sends when you're back.</p>
			{/if}
			{@render children()}
		</div>
	</div>
	<nav class="fixed inset-x-0 bottom-0 z-20 grid grid-cols-5 border-t border-line bg-page/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden" aria-label="Main">
		{#each TABS as t (t.href)}
			<a href={t.href} class="flex h-14 flex-col items-center justify-center gap-1 text-[0.6875rem] font-medium {active(t.href) ? 'text-ink' : 'text-muted'}" aria-current={active(t.href) ? 'page' : undefined}>
				<Icon name={t.icon} size={22} />
				{t.label}
			</a>
		{/each}
	</nav>
	{#if !checkin.open}<MicButton />{/if}
	<CaptureSheet />
	<CheckinFlow />
{:else}
	{@render children()}
{/if}
