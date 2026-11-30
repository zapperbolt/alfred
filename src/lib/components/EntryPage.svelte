<script lang="ts">
	// The owner's page (senate D4): tidied text by default, "As said" one tap away,
	// changed words faintly underlined, and never a text swap mid-read.
	import type { JournalRow } from '$lib/client/api';
	import { underlinePieces } from '$lib/underline';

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
</script>

<article class="space-y-3">
	<p class="prose-page">
		{#if asSaid}{raw}{:else}{#each pieces as p, i (i)}{#if p.changed}<span class="underline decoration-faint decoration-dotted underline-offset-4">{p.text}</span>{:else}{p.text}{/if}{/each}{/if}
	</p>
	<div class="flex items-center gap-3 text-xs text-muted">
		{#if tidied || asSaid}
			<button type="button" class="min-h-0 underline-offset-2 hover:underline" onclick={() => (asSaid = !asSaid)}>
				{asSaid ? 'Show tidied' : 'As said'}
			</button>
		{/if}
		{#if tidiedSince}
			<button type="button" class="min-h-0 text-accent" onclick={() => (shownBody = journal.body)}>Tidied · view</button>
		{/if}
		{#if journal.clean_method === 'owner'}<span>Edited by you</span>{/if}
	</div>
</article>
