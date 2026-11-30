<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { api } from '$lib/client/api';
	import { checkin } from '$lib/client/checkin.svelte';
	import { shouldAutoOpen } from '$lib/client/checkin-draft';
	import { shortDate } from '$lib/dates';
	import { renderMarkdownSafe } from '$lib/markdown';
	import PromptLine from '$lib/components/PromptLine.svelte';
	import WeekInWords from '$lib/components/WeekInWords.svelte';
	import WelcomeBack from '$lib/components/WelcomeBack.svelte';
	import Check from '$lib/components/ui/Check.svelte';
	import Icon from '$lib/components/ui/Icon.svelte';
	import Section from '$lib/components/ui/Section.svelte';

	let { data } = $props();

	const longDate = $derived(new Date(`${data.date}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }));
	let intentionText = $state('');
	let editingIntention = $state(false);
	let undoTask = $state<string | null>(null);

	// The evening check-in opens itself once per evening (owner's decision, 2026-11-30).
	$effect(() => {
		if (shouldAutoOpen(data.checkin, data.date)) checkin.show(data.date, data.intention?.body ?? null);
	});

	async function setIntention() {
		if (!intentionText.trim()) return;
		await api.post('/api/rituals', { action: 'intention', text: intentionText });
		intentionText = '';
		editingIntention = false;
		await invalidateAll();
	}
	async function complete(id: string) {
		await api.patch('tasks', id, { status: 'done' });
		undoTask = id;
		setTimeout(() => (undoTask === id ? (undoTask = null) : null), 5000);
		await invalidateAll();
	}
	async function undoComplete() {
		if (!undoTask) return;
		await api.patch('tasks', undoTask, { status: 'todo' });
		undoTask = null;
		await invalidateAll();
	}
	async function tick(id: string) {
		await api.toggleHabit(id, data.today);
		await invalidateAll();
	}
	async function followUp(id: string, answer: 'done' | 'still_on' | 'let_go') {
		await api.post('/api/rituals', { action: 'follow-up', task_id: id, answer });
		await invalidateAll();
	}
</script>

<svelte:head><title>Alfred</title></svelte:head>

{#snippet taskRows()}
	<ul class="rows">
		{#each data.tasks as t (t.id)}
			<li class="row">
				<Check label="Complete {t.title}" onclick={() => complete(t.id)} />
				<span class="flex-1 leading-snug">{t.title}</span>
				{#if t.due_date && t.due_date !== data.today}<span class="text-xs text-muted">{shortDate(t.due_date)}</span>{/if}
			</li>
		{/each}
	</ul>
	{#if undoTask}<p class="text-sm text-muted" role="status">Done. <button type="button" class="btn-text accent" onclick={undoComplete}>Undo</button></p>{/if}
{/snippet}

<main class="page">
	<header class="flex flex-col gap-1">
		<p class="eyebrow">{data.greeting}</p>
		<h1>{longDate}</h1>
	</header>

	{#if data.welcomeBack}
		<WelcomeBack lastPage={data.lastPage} overdueCount={data.overdueCount} />
	{/if}

	{#if data.mode === 'morning' && data.overview}
		<!-- The morning overview: what's possible today, never what was missed. -->
		<Section title="Your day" card>
			<div class="flex flex-col gap-1">
				<p class="eyebrow">One thing today</p>
				{#if data.intention && !editingIntention}
					<button type="button" class="serif -mx-1 rounded-lg px-1 py-1 text-left text-xl leading-snug hover:bg-well" onclick={() => ((intentionText = data.intention?.body ?? ''), (editingIntention = true))}>
						{data.intention.body}
					</button>
				{:else}
					<form
						class="flex gap-2"
						onsubmit={(e) => {
							e.preventDefault();
							void setIntention();
						}}
					>
						<input class="field flex-1" bind:value={intentionText} placeholder="What matters most today?" aria-label="One thing today" />
						<button class="btn-ghost" disabled={!intentionText.trim()}>Set</button>
					</form>
				{/if}
			</div>

			{#if data.overview.fromLastNight}
				<a href="/journal/{data.overview.fromLastNight.journal_id}" class="flex flex-col gap-1 rounded-xl bg-well px-4 py-3">
					<span class="text-xs font-semibold text-muted">Last night you said you'd do differently</span>
					<span class="serif leading-snug">“{data.overview.fromLastNight.text}”</span>
				</a>
			{/if}

			{#if data.tasks.length}
				<div class="flex flex-col">
					<p class="eyebrow">To do</p>
					{@render taskRows()}
				</div>
			{/if}

			{#if data.overview.habitsToGo.length}
				<div class="flex flex-col gap-2">
					<p class="eyebrow">This week</p>
					<ul class="flex flex-wrap gap-2">
						{#each data.overview.habitsToGo as h (h.id)}
							<li class="chip">{h.name} <span class="text-muted">· {h.left} more</span></li>
						{/each}
					</ul>
				</div>
			{/if}

			{#if !data.tasks.length && !data.overview.habitsToGo.length}
				<p class="text-sm text-muted">Nothing is due today. A good day to choose one thing.</p>
			{/if}
		</Section>
	{:else if data.mode === 'evening'}
		{#if data.checkin === 'done'}
			<a href="/journal" class="card flex items-center gap-4">
				<span class="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent"><Icon name="check" /></span>
				<span class="flex flex-col"><span class="font-semibold">Tonight's check-in is done</span><span class="text-sm text-muted">Read it in your journal</span></span>
			</a>
		{:else}
			<button type="button" class="card flex w-full items-center gap-4 text-left" onclick={() => checkin.show(data.date, data.intention?.body ?? null)}>
				<span class="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-ink text-page"><Icon name="moon" /></span>
				<span class="flex flex-1 flex-col"><span class="font-semibold">Evening check-in</span><span class="text-sm text-muted">A few questions · about 2 minutes</span></span>
				<Icon name="right" class="text-faint" />
			</button>
		{/if}
	{:else}
		<PromptLine prompt={data.prompt} />
	{/if}

	{#each data.followUps as t (t.id)}
		<Section card>
			<p class="text-sm text-muted">You asked to be held to this</p>
			<p class="serif text-xl leading-snug">“{t.title}”</p>
			<div class="grid grid-cols-3 gap-2">
				<button type="button" class="btn-ghost px-2" onclick={() => followUp(t.id, 'done')}>Done</button>
				<button type="button" class="btn-ghost px-2" onclick={() => followUp(t.id, 'still_on')}>Still on</button>
				<button type="button" class="btn-ghost px-2" onclick={() => followUp(t.id, 'let_go')}>Let go</button>
			</div>
		</Section>
	{/each}

	{#if data.weekInWords}<WeekInWords week={data.weekInWords} />{/if}

	{#if data.noticedCount}
		<a href="/inbox?waiting=1" class="card flex items-center justify-between py-4">
			<span>Alfred noticed {data.noticedCount} {data.noticedCount === 1 ? 'thing' : 'things'}</span>
			<Icon name="right" class="text-faint" />
		</a>
	{/if}

	{#if data.mode !== 'morning' && data.tasks.length}
		<Section title="Today">{@render taskRows()}</Section>
	{/if}

	{#if data.habits.length}
		<Section title="Habits">
			<ul class="flex flex-wrap gap-2">
				{#each data.habits as h (h.id)}
					<li>
						<button type="button" class="chip" aria-pressed={h.doneToday} onclick={() => tick(h.id)}>
							{#if h.doneToday}<Icon name="check" size={16} class="text-accent" />{/if}
							{h.name}
							<span class="text-muted">{h.week.done}/{h.week.target}</span>
						</button>
					</li>
				{/each}
			</ul>
		</Section>
	{/if}

	{#if data.important.length}
		<Section title="Important">
			<ul class="rows">
				{#each data.important as n (n.id)}
					<li><a href="/notes?open={n.id}" class="row"><Icon name="star" size={18} class="text-accent" /><span class="flex-1">{n.title}</span></a></li>
				{/each}
			</ul>
		</Section>
	{/if}

	{#if data.reflection && (data.reflection.learnings || data.reflection.briefing)}
		<details class="card group">
			<summary class="flex cursor-pointer list-none items-center justify-between"><span class="font-semibold">From yesterday</span><Icon name="right" class="text-faint transition-transform group-open:rotate-90" /></summary>
			<div class="mt-3 flex flex-col gap-3 text-[0.9375rem] leading-relaxed [&_li]:mt-1 [&_ul]:list-disc [&_ul]:pl-5">
				{#if data.reflection.learnings}{@html renderMarkdownSafe(data.reflection.learnings)}{/if}
			</div>
		</details>
	{/if}

	{#each data.onThisDay as group (group.label)}
		{#each group.entries.slice(0, 1) as e (e.id)}
			<a href="/journal/{e.id}" class="flex flex-col gap-1">
				<span class="eyebrow">{group.label}</span>
				<span class="serif line-clamp-3 text-lg leading-snug">“{e.body}”</span>
			</a>
		{/each}
	{/each}
</main>
