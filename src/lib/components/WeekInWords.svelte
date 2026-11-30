<script lang="ts">
	// "Your week in your own words" (senate D18): your sentences, simple counts, one question.
	import { sheet } from '$lib/client/sheet.svelte';
	import type { WeekInWords } from '$lib/server/rituals';
	let { week }: { week: WeekInWords } = $props();
	const day = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', timeZone: 'UTC' });
</script>

<section class="card flex flex-col gap-4">
	<h2 class="text-xl">Your week in your own words</h2>
	{#if week.quotes.length}
		<ul class="space-y-3">
			{#each week.quotes as q (q.journal_id)}
				<li>
					<a href="/journal/{q.journal_id}" class="flex flex-col gap-1">
						<span class="text-xs text-muted">{day(q.date)} you wrote</span>
						<span class="serif text-lg leading-snug break-words">“{q.text}”</span>
					</a>
				</li>
			{/each}
		</ul>
	{:else}
		<p class="text-sm text-muted">A quiet week on the page. That's alright.</p>
	{/if}
	{#if week.habits.length}
		<ul class="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
			{#each week.habits as h (h.name)}<li>{h.name}: {h.done} of {h.target}</li>{/each}
		</ul>
	{/if}
	{#if week.kept.length || week.letGo.length}
		<div class="flex flex-col gap-1 text-sm text-muted">
			{#if week.kept.length}<p>Kept: {week.kept.map((t) => t.title).join(', ')}.</p>{/if}
			{#if week.letGo.length}<p>Let go: {week.letGo.map((t) => t.title).join(', ')}.</p>{/if}
		</div>
	{/if}
	<button type="button" class="group flex w-full flex-col gap-1 border-t border-line pt-4 text-left" onclick={() => sheet.show('record', week.question)}>
		<span class="serif text-lg leading-snug">{week.question}</span>
		<span class="text-sm text-muted group-hover:text-accent">Tap to answer, out loud or in writing</span>
	</button>
</section>
