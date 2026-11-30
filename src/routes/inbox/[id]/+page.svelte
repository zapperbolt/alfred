<script lang="ts">
	import { page } from '$app/state';
	import { invalidateAll } from '$app/navigation';
	import { api, ApiError } from '$lib/client/api';
	import NoticedChips from '$lib/components/NoticedChips.svelte';
	import Icon from '$lib/components/ui/Icon.svelte';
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
		note: (id) => `/notes?open=${id}`,
		event: () => '/calendar',
		person: (id) => `/people/${id}`
	};
	const KIND_WORD: Record<string, string> = { task: 'Task', goal: 'Goal', habit: 'Habit', habit_log: 'Habit, done', note: 'Note', event: 'Event', person: 'Person' };
	const when = (iso: string) => new Date(iso).toLocaleString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: page.data.timezone ?? undefined });

	let busy = $state(false);
	let error = $state('');
	async function run(p: () => Promise<unknown>) {
		if (busy) return;
		busy = true;
		error = '';
		try {
			await p();
		} catch (e) {
			error = e instanceof ApiError ? e.message : 'That did not work. Try again.';
		}
		busy = false;
		await invalidateAll();
	}
	const addToJournal = () => run(async () => data.journal && (await api.patch('journal', data.journal.id, { quick: 0 })));
	const notNow = () => run(async () => (local = (await api.action(capture.id, 'discard')).capture));
</script>

<svelte:head><title>Inbox · Alfred</title></svelte:head>

<main class="page">
	<PageHeader title="Exactly as {capture.source === 'voice' ? 'said' : 'typed'}" subtitle={when(capture.created_at)} back={{ href: '/inbox', label: 'Inbox' }} />
	<p class="card leading-relaxed break-words whitespace-pre-wrap">{capture.raw_input}</p>

	{#if data.journal}
		{#if data.journal.quick}
			<div class="-mt-4 flex flex-col items-start">
				<p class="text-sm text-muted">Kept as a note to self, not in your journal.</p>
				<button type="button" class="btn-text accent" disabled={busy} onclick={addToJournal}>Add to journal</button>
			</div>
		{:else}
			<a href="/journal/{data.journal.id}" class="btn-text accent -mt-4 gap-1 self-start">Open the journal page<Icon name="right" size={16} /></a>
		{/if}
	{/if}
	{#if error}<p class="text-sm text-accent" role="alert">{error}</p>{/if}

	{#if capture.filed_refs.length}
		<Section title="Kept from this">
			<ul class="rows">
				{#each capture.filed_refs as r (r.kind + r.id)}
					<li>
						<a href={HREF[r.kind]?.(r.id) ?? '/inbox'} class="row">
							<span class="min-w-0 flex-1 leading-snug break-words">{r.title}</span>
							<span class="shrink-0 text-xs text-muted">{KIND_WORD[r.kind] ?? r.kind}</span>
							<Icon name="right" size={18} class="shrink-0 text-faint" />
						</a>
					</li>
				{/each}
			</ul>
		</Section>
	{/if}

	{#if !['filed', 'discarded'].includes(capture.status)}
		<Section card>
			<NoticedChips {capture} onchange={(c) => ((local = c), invalidateAll())} />
			{#if capture.status === 'review' || capture.status === 'question'}
				<button type="button" class="btn-text self-start" disabled={busy} onclick={notNow}>Not now</button>
			{/if}
		</Section>
	{/if}
</main>
