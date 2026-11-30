<script lang="ts">
	// The owner's page (senate D4): tidied text by default, "As said" one tap away,
	// changed words faintly underlined, and never a text swap mid-read.
	import type { JournalRow } from '$lib/client/api';
	import { underlinePieces } from '$lib/underline';
	import { checkinBlocks } from '$lib/checkin-questions';

	let { journal, raw, live = false }: { journal: JournalRow; raw: string; live?: boolean } = $props();

	let asSaid = $state(false);
	// While the page is open, keep the body that was first shown; a later tidy shows a marker.
	let shownBody = $state<string | null>(null);
	$effect(() => {
		if (shownBody === null || !live) shownBody = journal.body;
	});
	const tidiedSince = $derived(live && shownBody !== null && shownBody !== journal.body);

	type Edit = { from: string; to: string };
	const edits = $derived((() => {
		try {
			return (JSON.parse(journal.applied_edits ?? '[]') as Edit[]).filter((e) => e.to.trim());
		} catch {
			return [] as Edit[];
		}
	})());

	// Every changed word is underlined, in any order (delta I-C5).
	const pieces = $derived.by(() => {
		const text = shownBody ?? journal.body;
		if (!edits.length || (shownBody !== null && shownBody !== journal.body)) return [{ text, changed: false }];
		return underlinePieces(text, edits);
	});
	// "As said" is always there when the page differs from what was said, edited by the owner or not (D4).
	const tidied = $derived(raw.trim() !== journal.body.trim());
	// An evening check-in reads as questions with the owner's answers under them.
	const blocks = $derived((journal.tags ?? '').includes('"checkin"') ? checkinBlocks(shownBody ?? journal.body) : null);
</script>

<article class="flex flex-col gap-4">
	{#if blocks && !asSaid}
		{#each blocks as b, i (i)}
			<div class="flex flex-col gap-1">
				{#if b.question}<p class="text-xs font-semibold text-muted">{b.question}</p>{/if}
				<p class="prose-page break-words">{b.text}</p>
			</div>
		{/each}
	{:else}
		<!-- One line on purpose: .prose-page keeps whitespace, so no indentation may leak in. -->
		<p class="prose-page break-words">{#if asSaid}{raw}{:else}{#each pieces as p, i (i)}{#if p.changed}<span class="underline decoration-faint decoration-dotted underline-offset-4">{p.text}</span>{:else}{p.text}{/if}{/each}{/if}</p>
	{/if}
	{#if tidied || asSaid || tidiedSince || journal.clean_method === 'owner'}
	<div class="-my-2 flex flex-wrap items-center gap-x-3 text-xs text-muted">
		{#if tidied || asSaid}
			<button type="button" class="btn-text -ml-1 text-xs" onclick={() => (asSaid = !asSaid)}>
				{asSaid ? 'Show tidied' : 'As said'}
			</button>
		{/if}
		{#if tidiedSince}
			<button type="button" class="btn-text accent text-xs" onclick={() => (shownBody = journal.body)}>Tidied · view</button>
		{/if}
		{#if journal.clean_method === 'owner'}<span>Edited by you</span>{/if}
	</div>
	{/if}
</article>
