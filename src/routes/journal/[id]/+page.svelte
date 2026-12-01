<script lang="ts">
	import { goto, invalidateAll } from '$app/navigation';
	import { api, ApiError } from '$lib/client/api';
	import EntryPage from '$lib/components/EntryPage.svelte';
	import CoachReply from '$lib/components/CoachReply.svelte';
	import { sheet } from '$lib/client/sheet.svelte';
	import PageHeader from '$lib/components/ui/PageHeader.svelte';

	let { data } = $props();
	let editing = $state(false);
	let draft = $state('');
	let confirmDelete = $state(false);
	let busy = $state(false);
	let error = $state('');
	const long = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

	async function save() {
		if (busy || !draft.trim()) return;
		busy = true;
		error = '';
		try {
			await api.patch('journal', data.journal.id, { body: draft });
			editing = false;
			await invalidateAll();
		} catch (e) {
			error = e instanceof ApiError && e.status < 500 ? e.message : "That didn't save. Your words are still here; try again in a moment.";
		} finally {
			busy = false;
		}
	}
	async function remove() {
		if (busy) return;
		busy = true;
		error = '';
		try {
			await api.remove('journal', data.journal.id);
			await goto('/journal');
		} catch (e) {
			error = e instanceof ApiError && e.status < 500 ? e.message : "That didn't delete. Try again in a moment.";
		} finally {
			busy = false;
		}
	}
</script>

<svelte:head><title>{long(data.journal.date)} · Alfred</title></svelte:head>

<main class="page">
	<PageHeader title={long(data.journal.date)} subtitle={data.journal.mood ? `Felt ${data.journal.mood}/5` : undefined} back={{ href: '/journal', label: 'Journal' }} />

	{#if editing}
		<div class="flex flex-col gap-3">
			<textarea class="field prose-page min-h-80 text-[1.1875rem] leading-[1.65]" bind:value={draft} aria-label="Your page"></textarea>
			<p class="text-xs text-muted">Once you edit a page it's yours: Alfred never tidies it again. What you originally said is always kept.</p>
			<div class="grid grid-cols-2 gap-3">
				<button type="button" class="btn-ghost" onclick={() => ((editing = false), (error = ''))}>Cancel</button>
				<button type="button" class="btn" disabled={busy || !draft.trim()} onclick={save}>{busy ? 'Saving…' : 'Save'}</button>
			</div>
			{#if error}<p class="text-sm text-accent" role="alert">{error}</p>{/if}
		</div>
	{:else}
		<div class="card"><EntryPage journal={data.journal} raw={data.capture?.raw_input ?? data.journal.body} /></div>
		{#if data.reply}<CoachReply reply={data.reply} onanswer={() => data.reply && sheet.answer(data.reply.capture_id, data.reply.question)} />{/if}
		<div class="flex flex-wrap gap-2">
			<button type="button" class="chip" onclick={() => ((draft = data.journal.body), (editing = true))}>Edit</button>
			{#if data.capture}<a class="chip" href="/inbox/{data.capture.id}">What Alfred noticed</a>{/if}
			{#if confirmDelete}
				<button type="button" class="chip on" disabled={busy} onclick={remove}>Delete for good</button>
				<button type="button" class="chip" onclick={() => (confirmDelete = false)}>Keep it</button>
			{:else}
				<button type="button" class="chip" onclick={() => (confirmDelete = true)}>Delete</button>
			{/if}
		</div>
		{#if error}<p class="text-sm text-accent" role="alert">{error}</p>{/if}
		{#if data.capture}<p class="text-xs text-muted">The words exactly as you {data.capture.source === 'voice' ? 'said' : 'typed'} them stay in the Inbox even if you delete this page.</p>{/if}
		{#if data.related.length}
			<section class="flex flex-col gap-3" aria-label="You wrote about this before">
				<p class="eyebrow">You wrote about this before</p>
				{#each data.related as r (r.id)}
					<a href="/journal/{r.id}" class="flex flex-col gap-1 rounded-card bg-well px-4 py-3">
						<span class="text-xs text-muted">{long(r.date)}</span>
						<span class="serif line-clamp-3 leading-snug break-words">{r.body}</span>
					</a>
				{/each}
			</section>
		{/if}
	{/if}
</main>
