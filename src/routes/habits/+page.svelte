<script lang="ts">
	// Weekly counts, never a day streak (senate D13). A missed day is an empty
	// circle, never red, and never resets anything.
	import { invalidateAll } from '$app/navigation';
	import { api } from '$lib/client/api';

	let { data } = $props();
	let name = $state('');
	let target = $state(3);
	let minimum = $state('');
	const active = $derived(data.habits.filter((h) => h.active));
	const archived = $derived(data.habits.filter((h) => !h.active));
	const dayLetter = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'narrow' });

	async function tick(id: string, date: string, min = false) {
		await api.toggleHabit(id, date, min);
		await invalidateAll();
	}
	async function add() {
		if (!name.trim()) return;
		await api.create('habits', { name, target_per_week: target, minimum: minimum || null, frequency: `${target}x per week` });
		name = '';
		minimum = '';
		await invalidateAll();
	}
</script>

<svelte:head><title>Habits · Alfred</title></svelte:head>

<main class="mx-auto max-w-xl px-5 pt-[max(2rem,env(safe-area-inset-top))]">
	<h1 class="text-3xl">Habits</h1>
	<p class="mt-1 text-sm text-muted">Counted by the week. A missed day is just a day.</p>

	<ul class="mt-6 space-y-6">
		{#each active as h (h.id)}
			<li>
				<div class="flex items-baseline justify-between gap-3">
					<a href="/habits/{h.id}" class="font-medium">{h.name}</a>
					<span class="text-sm text-muted">{h.week.done} of {h.week.target} this week</span>
				</div>
				<div class="mt-2 flex gap-1.5">
					{#each h.week.days as d (d.date)}
						<button
							type="button"
							disabled={d.date > data.today}
							class="flex h-10 min-h-0 w-10 flex-col items-center justify-center rounded-full border text-xs {d.done ? 'border-accent bg-accent-soft' : 'border-line'} {d.date === data.today ? 'ring-1 ring-ink/20' : ''} disabled:opacity-30"
							aria-label="{h.name}, {d.date}{d.done ? ', done' : ''}"
							aria-pressed={d.done}
							onclick={() => tick(h.id, d.date)}
						>
							<span>{dayLetter(d.date)}</span>
							{#if d.minimum}<span class="h-1 w-1 rounded-full bg-accent" aria-label="the 2-minute version"></span>{/if}
						</button>
					{/each}
				</div>
				<p class="mt-2 text-xs text-muted">
					{h.weeksOnTarget ? `${h.weeksOnTarget} ${h.weeksOnTarget === 1 ? 'week' : 'weeks'} on target` : 'A fresh week'}
					{#if h.minimum && !h.doneToday}
						· <button type="button" class="min-h-0 text-accent" onclick={() => tick(h.id, data.today, true)}>Did the 2-minute version: {h.minimum}</button>
					{/if}
				</p>
			</li>
		{:else}
			<li class="text-sm text-muted">No habits yet. Say one out loud ("I want to read three times a week"), or add it here.</li>
		{/each}
	</ul>

	<form
		class="card mt-8 space-y-3 p-4"
		onsubmit={(e) => {
			e.preventDefault();
			void add();
		}}
	>
		<h2 class="text-lg">New habit</h2>
		<input class="field" bind:value={name} placeholder="e.g. Read" aria-label="Habit" />
		<label class="block text-sm">Times a week
			<select class="field" bind:value={target}>{#each [1, 2, 3, 4, 5, 6, 7] as n (n)}<option value={n}>{n === 7 ? 'Every day' : n}</option>{/each}</select>
		</label>
		<input class="field" bind:value={minimum} placeholder="2-minute version (optional), e.g. one page" aria-label="2-minute version" />
		<button class="btn-ghost w-full" disabled={!name.trim()}>Add habit</button>
	</form>

	{#if archived.length}
		<details class="mt-6 text-sm text-muted">
			<summary>Resting habits</summary>
			<ul class="mt-2 space-y-1">{#each archived as h (h.id)}<li><a href="/habits/{h.id}">{h.name}</a></li>{/each}</ul>
		</details>
	{/if}
</main>
