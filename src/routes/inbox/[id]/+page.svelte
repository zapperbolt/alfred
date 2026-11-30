<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { api } from '$lib/client/api';
	import NoticedChips from '$lib/components/NoticedChips.svelte';
	import PageHeader from '$lib/components/ui/PageHeader.svelte';
	import Section from '$lib/components/ui/Section.svelte';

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

<main class="page">
	<PageHeader title="Exactly as {capture.source === 'voice' ? 'said' : 'typed'}" subtitle={when(capture.created_at)} back={{ href: '/inbox', label: 'Inbox' }} />
	<p class="card leading-relaxed whitespace-pre-wrap">{capture.raw_input}</p>

	{#if data.journal}
		{#if data.journal.quick}
			<p class="text-sm text-muted">Kept as a note to self, not in your journal. <button type="button" class="btn-text accent" onclick={addToJournal}>Add to journal</button></p>
		{:else}
			<a href="/journal/{data.journal.id}" class="btn-text accent self-start">Open the journal page ›</a>
		{/if}
	{/if}

	{#if capture.filed_refs.length}
		<Section title="Kept from this">
			<ul class="rows">
				{#each capture.filed_refs as r (r.kind + r.id)}<li><a href={HREF[r.kind](r.id)} class="row justify-between"><span>{r.title}</span><span class="text-xs text-muted">{r.kind === 'habit_log' ? 'habit, done' : r.kind}</span></a></li>{/each}
			</ul>
		</Section>
	{/if}

	{#if !['filed', 'discarded'].includes(capture.status)}
		<Section card>
			<NoticedChips {capture} onchange={(c) => ((local = c), invalidateAll())} />
			{#if capture.status === 'review' || capture.status === 'question'}
				<button type="button" class="btn-text self-start" onclick={async () => ((local = (await api.action(capture.id, 'discard')).capture), invalidateAll())}>Not now</button>
			{/if}
		</Section>
	{/if}
</main>
