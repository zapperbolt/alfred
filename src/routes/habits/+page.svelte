<script lang="ts">
	// Weekly counts, never a day streak (senate D13). A missed day is an empty
	// circle, never red, and never resets anything.
	import { invalidateAll } from '$app/navigation';
	import { api } from '$lib/client/api';
	import EmptyState from '$lib/components/ui/EmptyState.svelte';
	import Icon from '$lib/components/ui/Icon.svelte';
	import PageHeader from '$lib/components/ui/PageHeader.svelte';
	import Section from '$lib/components/ui/Section.svelte';

	let { data } = $props();
	let adding = $state(false);
	let name = $state('');
	let target = $state(3);
	let minimum = $state('');
	const active = $derived(data.habits.filter((h) => h.active));
	const resting = $derived(data.habits.filter((h) => !h.active));
	const dayLetter = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'narrow', timeZone: 'UTC' });

	async function tick(id: string, date: string, min = false) {
		await api.toggleHabit(id, date, min);
		await invalidateAll();
	}
	async function add() {
		if (!name.trim()) return;
		await api.create('habits', { name, target_per_week: target, minimum: minimum || null, frequency: target === 7 ? 'daily' : `${target}x per week` });
		name = '';
		minimum = '';
		adding = false;
		await invalidateAll();
	}
</script>

<svelte:head><title>Habits · Alfred</title></svelte:head>

<main class="page">
	<PageHeader title="Habits" subtitle="Counted by the week. A missed day is just a day." />

	{#if !active.length && !adding}
		<EmptyState text={'No habits yet. Say one out loud ("I want to read three times a week"), or add it here.'} />
	{/if}

	{#each active as h (h.id)}
		<section class="card flex flex-col gap-4">
			<div class="flex items-start justify-between gap-3">
				<a href="/habits/{h.id}" class="flex flex-col gap-0.5">
					<span class="font-semibold">{h.name}</span>
					<span class="text-xs text-muted">{h.weeksOnTarget ? `${h.weeksOnTarget} ${h.weeksOnTarget === 1 ? 'week' : 'weeks'} on target` : 'A fresh week'}</span>
				</a>
				<span class="text-sm text-muted tabular-nums">{h.week.done} of {h.week.target}</span>
			</div>
			<div class="grid grid-cols-7 gap-1">
				{#each h.week.days as d (d.date)}
					<button
						type="button"
						disabled={d.date > data.today}
						class="flex flex-col items-center gap-1.5 py-1 disabled:opacity-35"
						aria-label="{h.name}, {d.date}{d.done ? ', done' : ''}"
						aria-pressed={d.done}
						onclick={() => tick(h.id, d.date)}
					>
						<span class="text-[0.6875rem] font-medium {d.date === data.today ? 'text-ink' : 'text-muted'}">{dayLetter(d.date)}</span>
						<span class="flex h-9 w-9 items-center justify-center rounded-full border-[1.5px] {d.done ? 'border-accent bg-accent text-page' : d.date === data.today ? 'border-ink/40' : 'border-line'}">
							{#if d.done}<Icon name="check" size={16} />{/if}
						</span>
						<span class="h-1 w-1 rounded-full {d.minimum ? 'bg-accent' : 'bg-transparent'}" aria-hidden="true"></span>
					</button>
				{/each}
			</div>
			{#if h.minimum && !h.doneToday}
				<button type="button" class="btn-text accent -my-2 self-start" onclick={() => tick(h.id, data.today, true)}>Did the 2-minute version: {h.minimum}</button>
			{/if}
		</section>
	{/each}

	{#if adding}
		<form
			class="card flex flex-col gap-4"
			onsubmit={(e) => {
				e.preventDefault();
				void add();
			}}
		>
			<h2>New habit</h2>
			<label><span class="label">Habit</span><input class="field" bind:value={name} placeholder="e.g. Read" /></label>
			<div>
				<span class="label">Times a week</span>
				<div class="grid grid-cols-7 gap-1.5">
					{#each [1, 2, 3, 4, 5, 6, 7] as n (n)}
						<button type="button" class="chip h-11 justify-center px-0" aria-pressed={target === n} onclick={() => (target = n)}>{n}</button>
					{/each}
				</div>
			</div>
			<label><span class="label">2-minute version (optional)</span><input class="field" bind:value={minimum} placeholder="e.g. one page" /></label>
			<div class="grid grid-cols-2 gap-3">
				<button type="button" class="btn-ghost" onclick={() => (adding = false)}>Cancel</button>
				<button class="btn" disabled={!name.trim()}>Add habit</button>
			</div>
		</form>
	{:else}
		<button type="button" class="btn-ghost w-full" onclick={() => (adding = true)}><Icon name="plus" size={18} />New habit</button>
	{/if}

	{#if resting.length}
		<Section title="Resting">
			<ul class="rows">{#each resting as h (h.id)}<li><a href="/habits/{h.id}" class="row text-muted">{h.name}</a></li>{/each}</ul>
		</Section>
	{/if}
</main>
