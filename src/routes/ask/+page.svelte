<script lang="ts">
	import { goto } from '$app/navigation';
	import { api } from '$lib/client/api';
	import { shortDate } from '$lib/dates';
	import { renderMarkdownSafe } from '$lib/markdown';
	import Icon from '$lib/components/ui/Icon.svelte';
	import EmptyState from '$lib/components/ui/EmptyState.svelte';
	import PageHeader from '$lib/components/ui/PageHeader.svelte';
	import Section from '$lib/components/ui/Section.svelte';

	let { data } = $props();
	// What is typed stays put while the search catches up; only a change made
	// elsewhere (back and forward) replaces it.
	const urlQ = $derived(data.q);
	let q = $state('');
	let sent: string | null = null;
	$effect(() => {
		if (urlQ !== sent) {
			q = urlQ;
			sent = urlQ;
		}
	});
	let answer = $state<string | null>(null);
	let note = $state('');
	let busy = $state(false);
	let timer: ReturnType<typeof setTimeout> | undefined;

	const HREF: Record<string, (id: string, date: string | null) => string> = {
		task: (id) => `/tasks?open=${id}`,
		goal: (id) => `/goals/${id}`,
		habit: (id) => `/habits/${id}`,
		journal: (id) => `/journal/${id}`,
		note: (id) => `/notes?open=${id}`,
		capture: (id) => `/inbox/${id}`,
		person: (id) => `/people/${id}`,
		event: (_, date) => (date && isDate(date) ? `/calendar?month=${date.slice(0, 7)}&day=${date}` : '/calendar')
	};
	const KIND_WORD: Record<string, string> = {
		task: 'Task',
		goal: 'Goal',
		habit: 'Habit',
		journal: 'Journal',
		note: 'Note',
		capture: 'Said or typed',
		person: 'Person',
		event: 'Event'
	};
	const SUGGESTIONS = [
		'What ideas did I have last month?',
		'What has been bothering me lately?',
		'What did I say I wanted to achieve?',
		'What books did I want to read?'
	];
	function isDate(d: string) {
		return /^\d{4}-\d{2}-\d{2}$/.test(d);
	}

	function typed() {
		answer = null;
		note = '';
		clearTimeout(timer);
		timer = setTimeout(() => {
			sent = q;
			void goto(`?q=${encodeURIComponent(q)}`, { keepFocus: true, replaceState: true, noScroll: true });
		}, 250);
	}
	async function askAlfred() {
		if (!q.trim() || busy) return;
		busy = true;
		note = '';
		answer = null;
		type AskResult = { ok: boolean; answer?: string; reason?: string };
		const r = await api.post<AskResult>('/api/ask', { question: q }).catch((): AskResult => ({ ok: false, reason: 'error' }));
		busy = false;
		if (r.ok && r.answer) answer = r.answer;
		else
			note =
				r.reason === 'empty'
					? "I couldn't find anything about that yet."
					: r.reason === 'paused' || r.reason === 'quota'
						? "Alfred's AI is resting until tomorrow. Search still works."
						: 'That did not work. Try again.';
	}
</script>

<svelte:head><title>Ask · Alfred</title></svelte:head>

<main class="page">
	<PageHeader title="Ask Alfred" subtitle="Search your own words, or ask a question about them." back={{ href: '/progress', label: 'Progress' }} />
	<div class="flex flex-col gap-3">
		<form
			class="flex gap-2"
			onsubmit={(e) => {
				e.preventDefault();
				void askAlfred();
			}}
		>
			<input class="field min-w-0 flex-1" type="search" enterkeyhint="go" bind:value={q} oninput={typed} placeholder="What did I say about…" aria-label="Search or ask" />
			<button class="btn shrink-0" disabled={busy || !q.trim()}>Ask</button>
		</form>
		{#if busy}<p class="text-sm text-muted" role="status">Thinking…</p>{/if}
		{#if note}<p class="text-sm text-muted" role="status">{note}</p>{/if}
	</div>

	{#if answer}
		<section class="card flex flex-col gap-2 text-[0.9375rem] leading-relaxed break-words">{@html renderMarkdownSafe(answer)}</section>
	{/if}

	{#if data.hits.length}
		<Section title="Found in your words">
			<ul class="rows">
				{#each data.hits as h (h.kind + h.ref_id)}
					<li>
						<a href={HREF[h.kind]?.(h.ref_id, h.date) ?? '/'} class="flex flex-col gap-0.5 py-3">
							<span class="text-xs text-muted">{KIND_WORD[h.kind] ?? h.kind}{h.date ? ` · ${isDate(h.date) ? shortDate(h.date) : h.date}` : ''}</span>
							<span class="leading-snug break-words">{h.title}</span>
							{#if h.snippet}<span class="line-clamp-2 text-sm text-muted">{h.snippet}</span>{/if}
						</a>
					</li>
				{/each}
			</ul>
		</Section>
	{:else if data.q.trim()}
		<EmptyState text="Nothing in your words matches that yet." />
	{:else if !answer && !busy}
		<Section title="Try asking">
			<ul class="rows">
				{#each SUGGESTIONS as s (s)}
					<li>
						<button type="button" class="row w-full text-left" onclick={() => ((q = s), void askAlfred())}>
							<span class="min-w-0 flex-1 leading-snug">{s}</span>
							<Icon name="right" size={18} class="shrink-0 text-faint" />
						</button>
					</li>
				{/each}
			</ul>
		</Section>
	{/if}
</main>
