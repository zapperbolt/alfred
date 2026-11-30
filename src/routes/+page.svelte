<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { api } from '$lib/client/api';
	import { renderMarkdownSafe } from '$lib/markdown';
	import EveningSheet from '$lib/components/EveningSheet.svelte';
	import PromptLine from '$lib/components/PromptLine.svelte';
	import WeekInWords from '$lib/components/WeekInWords.svelte';
	import WelcomeBack from '$lib/components/WelcomeBack.svelte';

	let { data } = $props();

	const longDate = $derived(new Date(`${data.date}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }));
	let intentionText = $state('');
	let undoTask = $state<string | null>(null);

	async function setIntention() {
		if (!intentionText.trim()) return;
		await api.post('/api/rituals', { action: 'intention', text: intentionText });
		intentionText = '';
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
	const when = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short' });
</script>

<svelte:head><title>Alfred</title></svelte:head>

<main class="mx-auto max-w-xl space-y-10 px-5 pt-[max(2rem,env(safe-area-inset-top))]">
	<header>
		<p class="text-sm text-muted">{data.greeting}</p>
		<h1 class="mt-1 text-3xl">{longDate}</h1>
	</header>

	{#if data.welcomeBack}
		<WelcomeBack lastPage={data.lastPage} overdueCount={data.overdueCount} />
	{/if}

	{#if data.mode === 'evening'}
		<EveningSheet prompt={data.prompt} intention={data.intention} moodPageId={data.moodPage?.id ?? null} mood={data.moodPage?.mood ?? null} />
	{:else}
		<section class="space-y-5">
			<PromptLine prompt={data.prompt} />
			{#if data.mode === 'morning'}
				{#if data.intention}
					<p class="text-sm text-muted">One thing today: <span class="text-ink">{data.intention.body}</span></p>
				{:else}
					<form
						class="flex gap-2"
						onsubmit={(e) => {
							e.preventDefault();
							void setIntention();
						}}
					>
						<input class="field mt-0 flex-1" bind:value={intentionText} placeholder="One thing today? (optional)" aria-label="One thing today" />
						<button class="btn-ghost" disabled={!intentionText.trim()}>Set</button>
					</form>
				{/if}
			{/if}
		</section>
	{/if}

	{#each data.followUps as t (t.id)}
		<section class="card space-y-3 p-4">
			<p class="text-sm text-muted">You asked to be held to this:</p>
			<p class="serif text-lg">“{t.title}”</p>
			<p class="text-sm">Did it happen?</p>
			<div class="flex flex-wrap gap-2">
				<button type="button" class="btn-ghost" onclick={() => followUp(t.id, 'done')}>Done</button>
				<button type="button" class="btn-ghost" onclick={() => followUp(t.id, 'still_on')}>Still on</button>
				<button type="button" class="btn-ghost" onclick={() => followUp(t.id, 'let_go')}>Let go</button>
			</div>
		</section>
	{/each}

	{#if data.weekInWords}<WeekInWords week={data.weekInWords} />{/if}

	<div class="space-y-8 border-t border-line pt-8">
		{#if data.noticedCount}
			<a href="/inbox?waiting=1" class="block text-sm text-muted hover:text-ink">Alfred noticed {data.noticedCount} {data.noticedCount === 1 ? 'thing' : 'things'} ›</a>
		{/if}

		{#if data.tasks.length}
			<section>
				<h2 class="text-lg">Today</h2>
				<ul class="mt-2 divide-y divide-line">
					{#each data.tasks as t (t.id)}
						<li class="flex items-center gap-3 py-2">
							<button type="button" class="h-6 min-h-0 w-6 shrink-0 rounded-full border border-faint" aria-label="Complete {t.title}" onclick={() => complete(t.id)}></button>
							<span class="flex-1">{t.title}</span>
							{#if t.due_date && t.due_date !== data.today}<span class="text-xs text-muted">{when(t.due_date)}</span>{/if}
						</li>
					{/each}
				</ul>
				{#if undoTask}<p class="mt-2 text-sm text-muted" role="status">Done. <button type="button" class="min-h-0 text-accent" onclick={undoComplete}>Undo</button></p>{/if}
			</section>
		{/if}

		{#if data.habits.length}
			<section>
				<h2 class="text-lg">Habits</h2>
				<ul class="mt-2 flex flex-wrap gap-2">
					{#each data.habits as h (h.id)}
						<li>
							<button
								type="button"
								class="rounded-full border px-3 py-2 text-sm {h.doneToday ? 'border-accent bg-accent-soft' : 'border-line'}"
								aria-pressed={h.doneToday}
								onclick={() => tick(h.id)}
							>
								{h.doneToday ? '✓ ' : ''}{h.name} <span class="text-muted">· {h.week.done} of {h.week.target} this week</span>
							</button>
						</li>
					{/each}
				</ul>
			</section>
		{/if}

		{#if data.important.length}
			<section>
				<h2 class="text-lg">Important</h2>
				<ul class="mt-2 space-y-1 text-sm">
					{#each data.important as n (n.id)}<li><a href="/notes?open={n.id}">★ {n.title}</a></li>{/each}
				</ul>
			</section>
		{/if}

		{#if data.reflection}
			<details class="text-sm">
				<summary class="cursor-pointer text-muted">From yesterday</summary>
				<div class="prose-sm mt-3 space-y-3">
					{#if data.reflection.briefing}{@html renderMarkdownSafe(data.reflection.briefing)}{/if}
					{#if data.reflection.learnings}{@html renderMarkdownSafe(data.reflection.learnings)}{/if}
				</div>
			</details>
		{/if}

		{#each data.onThisDay as group (group.label)}
			<section>
				<p class="text-xs text-muted">{group.label}, you wrote</p>
				{#each group.entries.slice(0, 1) as e (e.id)}
					<a href="/journal/{e.id}" class="serif mt-1 line-clamp-3 block text-lg leading-snug">“{e.body}”</a>
				{/each}
			</section>
		{/each}
	</div>
</main>
