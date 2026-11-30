<script lang="ts">
	import { goto } from '$app/navigation';
	import { api } from '$lib/client/api';
	import { renderMarkdownSafe } from '$lib/markdown';

	let { data } = $props();
	let q = $state('');
	$effect(() => {
		q = data.q;
	});
	let answer = $state<string | null>(null);
	let note = $state('');
	let busy = $state(false);
	let timer: ReturnType<typeof setTimeout> | undefined;

	const HREF: Record<string, (id: string) => string> = {
		task: (id) => `/tasks?open=${id}`,
		goal: (id) => `/goals/${id}`,
		habit: (id) => `/habits/${id}`,
		journal: (id) => `/journal/${id}`,
		note: (id) => `/notes?open=${id}`,
		capture: (id) => `/inbox/${id}`
	};

	function typed() {
		answer = null;
		note = '';
		clearTimeout(timer);
		timer = setTimeout(() => goto(`?q=${encodeURIComponent(q)}`, { keepFocus: true, replaceState: true, noScroll: true }), 250);
	}
	async function askAlfred() {
		if (!q.trim()) return;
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
						? "Alfred's AI is resting until tomorrow — search still works."
						: 'That did not work. Try again.';
	}
</script>

<svelte:head><title>Ask · Alfred</title></svelte:head>

<main class="mx-auto max-w-xl px-5 pt-[max(2rem,env(safe-area-inset-top))]">
	<h1 class="text-3xl">Ask Alfred</h1>
	<form
		class="mt-5 flex gap-2"
		onsubmit={(e) => {
			e.preventDefault();
			void askAlfred();
		}}
	>
		<input class="field mt-0 flex-1" bind:value={q} oninput={typed} placeholder="What did I say about…" aria-label="Search or ask" />
		<button class="btn" disabled={busy || !q.trim()}>{busy ? 'Thinking…' : 'Ask'}</button>
	</form>

	{#if answer}
		<section class="card mt-6 space-y-2 p-4 text-[0.9375rem] leading-relaxed">{@html renderMarkdownSafe(answer)}</section>
	{/if}
	{#if note}<p class="mt-4 text-sm text-muted" role="status">{note}</p>{/if}

	{#if data.hits.length}
		<h2 class="mt-8 text-sm font-medium text-muted">Found in your words</h2>
		<ul class="mt-2 divide-y divide-line">
			{#each data.hits as h (h.kind + h.ref_id)}
				<li>
					<a href={HREF[h.kind](h.ref_id)} class="block py-3">
						<span class="text-xs text-muted">{h.kind}{h.date ? ` · ${h.date}` : ''}</span>
						<span class="block">{h.title}</span>
						{#if h.snippet}<span class="block text-sm text-muted">{h.snippet}</span>{/if}
					</a>
				</li>
			{/each}
		</ul>
	{:else if data.q}
		<p class="mt-6 text-sm text-muted">Nothing matches yet.</p>
	{/if}
</main>
