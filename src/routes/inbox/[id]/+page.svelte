<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { api } from '$lib/client/api';
	import NoticedChips from '$lib/components/NoticedChips.svelte';

	let { data } = $props();
	// The latest copy after an action on this page; the server's copy otherwise.
	let local = $state<typeof data.capture | null>(null);
	const capture = $derived(local && local.id === data.capture.id ? local : data.capture);
	const HREF: Record<string, (id: string) => string> = {
		task: (id) => `/tasks?open=${id}`,
		goal: (id) => `/goals/${id}`,
		habit: (id) => `/habits/${id}`,
		habit_log: (id) => `/habits/${id}`,
		note: (id) => `/notes?open=${id}`
	};
	const when = (iso: string) => new Date(iso).toLocaleString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });

	async function addToJournal() {
		if (!data.journal) return;
		await api.patch('journal', data.journal.id, { quick: 0 });
		await invalidateAll();
	}
</script>

<svelte:head><title>Inbox · Alfred</title></svelte:head>

<main class="mx-auto max-w-xl space-y-6 px-5 pt-[max(2rem,env(safe-area-inset-top))]">
	<div>
		<a href="/inbox" class="text-sm text-muted">‹ Inbox</a>
		<p class="mt-3 text-sm text-muted">{when(capture.created_at)} · exactly as you {capture.source === 'voice' ? 'said' : 'typed'} it</p>
	</div>
	<p class="whitespace-pre-wrap">{capture.raw_input}</p>

	{#if data.journal}
		<p class="text-sm">
			{#if data.journal.quick}
				Kept as a note to self, not in your journal. <button type="button" class="min-h-0 text-accent" onclick={addToJournal}>Add to journal</button>
			{:else}
				<a href="/journal/{data.journal.id}" class="text-accent">Open the journal page ›</a>
			{/if}
		</p>
	{/if}

	{#if capture.summary}<p class="text-sm text-muted">{capture.summary}</p>{/if}

	{#if capture.filed_refs.length}
		<section>
			<h2 class="text-lg">Kept from this</h2>
			<ul class="mt-2 space-y-1 text-sm">
				{#each capture.filed_refs as r (r.kind + r.id)}<li><a href={HREF[r.kind](r.id)} class="text-accent">{r.title}</a> <span class="text-muted">· {r.kind === 'habit_log' ? 'habit, done' : r.kind}</span></li>{/each}
			</ul>
		</section>
	{/if}

	{#if !['filed', 'discarded'].includes(capture.status)}
		<NoticedChips {capture} onchange={(c) => ((local = c), invalidateAll())} />
		{#if capture.status === 'review' || capture.status === 'question'}
			<button type="button" class="min-h-0 text-xs text-muted" onclick={async () => ((local = (await api.action(capture.id, 'discard')).capture), invalidateAll())}>Not now</button>
		{/if}
	{/if}
</main>
