<script lang="ts">
	// "Your week in your own words" (senate D18), now the weekly session (coach
	// senate D14–D15): your sentences, simple counts, one question, and then up to
	// three things to hold yourself to this week, each with an optional plan.
	import { invalidateAll } from '$app/navigation';
	import { api, ApiError } from '$lib/client/api';
	import { sheet } from '$lib/client/sheet.svelte';
	import type { WeekInWords } from '$lib/server/rituals';
	let { week, held = [] }: { week: WeekInWords; held?: { id: string; title: string; if_then: string | null }[] } = $props();
	const day = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', timeZone: 'UTC' });

	const free = $derived(Math.max(0, 3 - held.length));
	let rows = $state([{ title: '', if_then: '' }]);
	let busy = $state(false);
	let error = $state('');
	let saved = $state(false);

	async function save() {
		const items = rows.filter((r) => r.title.trim()).slice(0, free);
		if (!items.length || busy) return;
		busy = true;
		error = '';
		try {
			await api.post('/api/rituals', { action: 'hold-week', items: items.map((r) => ({ title: r.title.trim(), if_then: r.if_then.trim() || null })) });
			saved = true;
			rows = [{ title: '', if_then: '' }];
			await invalidateAll();
		} catch (e) {
			error = e instanceof ApiError && e.status < 500 ? e.message : "That didn't save. Try again in a moment.";
		} finally {
			busy = false;
		}
	}
	async function letGo(id: string) {
		await api.post('/api/rituals', { action: 'follow-up', task_id: id, answer: 'let_go' }).catch(() => undefined);
		await invalidateAll();
	}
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

	<div class="flex flex-col gap-3 border-t border-line pt-4">
		<div class="flex flex-col gap-0.5">
			<span class="serif text-lg leading-snug">What will you hold yourself to this week?</span>
			<span class="text-sm text-muted">Up to three. Alfred asks once, at the end of the week. "Let go" is a fine answer.</span>
		</div>
		{#if held.length}
			<ul class="rows">
				{#each held as t (t.id)}
					<li class="flex items-center gap-3 py-2">
						<span class="min-w-0 flex-1 leading-snug">{t.title}{#if t.if_then}<span class="block text-sm text-muted">{t.if_then}</span>{/if}</span>
						<button type="button" class="chip shrink-0" onclick={() => letGo(t.id)}>Let go</button>
					</li>
				{/each}
			</ul>
		{/if}
		{#if saved && !free}
			<p class="text-sm text-muted">Held. See you at the end of the week.</p>
		{:else if free}
			{#each rows as r, i (i)}
				<div class="flex flex-col gap-2">
					<input class="field" placeholder="e.g. Gym three times" aria-label="Commitment {i + 1}" bind:value={r.title} maxlength="200" />
					{#if r.title.trim()}
						<input class="field text-sm" placeholder="If… then I'll… (optional)" aria-label="Plan for commitment {i + 1}" bind:value={r.if_then} maxlength="300" />
					{/if}
				</div>
			{/each}
			<div class="flex items-center justify-between gap-3">
				{#if rows.length < free && rows[rows.length - 1].title.trim()}
					<button type="button" class="btn-text -ml-1" onclick={() => (rows = [...rows, { title: '', if_then: '' }])}>Add another</button>
				{:else}<span></span>{/if}
				<button type="button" class="btn" disabled={busy || !rows.some((r) => r.title.trim())} onclick={save}>{busy ? 'Holding…' : 'Hold me to it'}</button>
			</div>
			{#if error}<p class="text-sm text-accent" role="alert">{error}</p>{/if}
		{/if}
	</div>
</section>
