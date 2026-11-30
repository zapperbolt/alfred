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
	import MicButton from '$lib/components/MicButton.svelte';

	let { data, children } = $props();
	let online = $state(true);

	const TABS = [
		{ href: '/', label: 'Today', icon: 'M4 12h16M12 4v16' },
		{ href: '/tasks', label: 'Tasks', icon: 'M5 12l4 4L19 6' },
		{ href: '/habits', label: 'Habits', icon: 'M12 3a9 9 0 1 0 9 9' },
		{ href: '/journal', label: 'Journal', icon: 'M6 4h10a2 2 0 0 1 2 2v14H8a2 2 0 0 1-2-2V4zM6 18a2 2 0 0 1 2-2h10' },
		{ href: '/more', label: 'More', icon: 'M5 12h.01M12 12h.01M19 12h.01' }
	];
	const MORE = ['/more', '/goals', '/notes', '/inbox', '/ask', '/settings'];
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
		<nav class="hidden w-56 shrink-0 flex-col gap-1 border-r border-line px-4 py-8 md:flex" aria-label="Main">
			<p class="serif mb-6 px-3 text-2xl">Alfred</p>
			{#each [...TABS.slice(0, 4), { href: '/goals', label: 'Goals', icon: '' }, { href: '/notes', label: 'Notes', icon: '' }, { href: '/inbox', label: 'Inbox', icon: '' }, { href: '/ask', label: 'Ask', icon: '' }, { href: '/settings', label: 'Settings', icon: '' }] as t (t.href)}
				<a href={t.href} class="rounded-xl px-3 py-2 text-sm {active(t.href) && t.href !== '/more' ? 'bg-well font-semibold' : 'text-muted hover:text-ink'}" aria-current={active(t.href) ? 'page' : undefined}>{t.label}</a>
			{/each}
		</nav>
		<div class="min-w-0 flex-1 pb-[calc(6rem+env(safe-area-inset-bottom))] md:pb-12">
			{#if !online}<p class="bg-well px-4 py-2 text-center text-xs text-muted" role="status">Offline. What you say is kept on this device and sends when you're back.</p>{/if}
			{@render children()}
		</div>
	</div>
	<nav class="fixed inset-x-0 bottom-0 z-20 flex border-t border-line bg-page/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden" aria-label="Main">
		{#each TABS as t (t.href)}
			<a href={t.href} class="flex flex-1 flex-col items-center gap-0.5 py-2 text-[0.6875rem] {active(t.href) ? 'text-ink' : 'text-faint'}" aria-current={active(t.href) ? 'page' : undefined}>
				<svg viewBox="0 0 24 24" class="h-6 w-6" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={t.icon} /></svg>
				{t.label}
			</a>
		{/each}
	</nav>
	<MicButton />
	<CaptureSheet />
{:else}
	{@render children()}
{/if}
