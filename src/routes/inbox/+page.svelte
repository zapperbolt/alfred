<script lang="ts">
	import { page } from '$app/state';
	import { checkinBlocks } from '$lib/checkin-questions';
	import EmptyState from '$lib/components/ui/EmptyState.svelte';
	import PageHeader from '$lib/components/ui/PageHeader.svelte';
	import Segmented from '$lib/components/ui/Segmented.svelte';
	let { data } = $props();
	const LABEL: Record<string, string> = {
		processing: 'Reading…',
		waiting: 'Waits for tomorrow',
		question: 'Alfred asks',
		review: 'Alfred noticed',
		failed: 'Try again',
		filing: 'Saving…',
		filed: 'Kept',
		discarded: 'Kept'
	};
	const when = (iso: string) => new Date(iso).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: page.data.timezone ?? undefined });
	/** A check-in shows only your answers, not Alfred's questions. */
	const preview = (c: { client_id: string; raw_input: string }) =>
		c.client_id.startsWith('checkin-') ? checkinBlocks(c.raw_input).map((b) => b.text).filter(Boolean).join(' · ') || c.raw_input : c.raw_input;
</script>

<svelte:head><title>Everything you said · Alfred</title></svelte:head>

<main class="page">
	<PageHeader title="Everything you said" subtitle="Each entry exactly as you said it, and what Alfred sorted from it." back={{ href: '/more', label: 'More' }} />
	<Segmented
		label="Which captures"
		value={data.waiting ? 'waiting' : 'all'}
		options={[
			{ id: 'all', label: 'All', href: '?' },
			{ id: 'waiting', label: 'Waiting for you', href: '?waiting=1' }
		]}
	/>
	{#if data.captures.length}
		<ul class="rows">
			{#each data.captures as c (c.id)}
				<li>
					<a href="/inbox/{c.id}" class="flex flex-col gap-1 py-3.5">
						<span class="flex items-center justify-between gap-3 text-xs text-muted">
							<span class="min-w-0 truncate">{when(c.created_at)} · {c.client_id.startsWith('checkin-') ? 'check-in' : c.source === 'voice' ? 'said' : 'typed'}</span>
							<span class="shrink-0 {['review', 'question', 'failed'].includes(c.status) ? 'font-medium text-accent' : ''}">{c.quick ? 'Note to self' : LABEL[c.status]}</span>
						</span>
						<span class="line-clamp-2 leading-snug break-words">{preview(c)}</span>
					</a>
				</li>
			{/each}
		</ul>
	{:else}
		<EmptyState text={data.waiting ? 'Nothing is waiting for you.' : 'Nothing here yet.'} />
	{/if}
</main>
