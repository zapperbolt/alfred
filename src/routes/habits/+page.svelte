<script lang="ts">
	// Habits in three plain sections: every day (by time of day), on set days,
	// and a number of times each week. A share of recent days and a 7-dot strip,
	// never a run of days (senate D13): a missed day is an empty dot, never red.
	import { invalidateAll } from '$app/navigation';
	import { api, ApiError } from '$lib/client/api';
	import Check from '$lib/components/ui/Check.svelte';
	import EmptyState from '$lib/components/ui/EmptyState.svelte';
	import Icon from '$lib/components/ui/Icon.svelte';
	import PageHeader from '$lib/components/ui/PageHeader.svelte';
	import Section from '$lib/components/ui/Section.svelte';
	import Segmented from '$lib/components/ui/Segmented.svelte';
	import { dayList, fmt, LETTER, NAME, readNumber, SCHEDULES, sentence, TIMES, WEEK } from './words';

	let { data } = $props();
	type Habit = (typeof data.habits)[number];

	let error = $state('');
	let adding = $state(false);
	let name = $state('');
	let schedule = $state('daily');
	let days = $state<number[]>([]);
	let perWeek = $state(3);
	let time = $state('anytime');
	let measured = $state(false);
	let unit = $state('');
	let target = $state('');
	let minimum = $state('');

	const active = $derived(data.habits.filter((h) => h.active));
	const resting = $derived(data.habits.filter((h) => !h.active));
	const daily = $derived(active.filter((h) => h.schedule === 'daily'));
	const dailyGroups = $derived(TIMES.map((t) => ({ ...t, habits: daily.filter((h) => h.time_of_day === t.id) })).filter((g) => g.habits.length));
	const setDays = $derived(active.filter((h) => h.schedule === 'days'));
	const weekly = $derived(active.filter((h) => h.schedule === 'weekly'));

	let busy = $state<Record<string, boolean>>({});
	async function act(p: Promise<unknown>) {
		error = '';
		try {
			await p;
		} catch (e) {
			error = e instanceof ApiError ? sentence(e.message) : "That didn't save. Try again in a moment.";
		}
		await invalidateAll();
	}
	async function tick(h: Habit, min = false) {
		if (busy[h.id]) return;
		busy[h.id] = true;
		await act(api.toggleHabit(h.id, data.today, min));
		busy[h.id] = false;
	}
	function logValue(h: Habit, input: HTMLInputElement) {
		const value = readNumber(input.value);
		if (value === undefined) {
			error = 'That needs to be a number.';
			input.value = h.valueToday === null || h.valueToday === undefined ? '' : String(h.valueToday);
			return;
		}
		if (value === h.valueToday) return;
		return act(api.post(`/api/habits/${h.id}/log`, { value, date: data.today }));
	}

	function toggleDay(d: number) {
		days = days.includes(d) ? days.filter((x) => x !== d) : [...days, d];
	}
	function reset() {
		name = '';
		schedule = 'daily';
		days = [];
		perWeek = 3;
		time = 'anytime';
		measured = false;
		unit = '';
		target = '';
		minimum = '';
	}
	let saving = $state(false);
	async function add() {
		if (saving) return;
		saving = true;
		try {
			await addHabit();
		} finally {
			saving = false;
		}
	}
	async function addHabit() {
		error = '';
		if (!name.trim()) return;
		if (schedule === 'days' && !days.length) {
			error = 'Pick at least one day.';
			return;
		}
		const targetValue = measured ? readNumber(target) : null;
		if (targetValue === undefined) {
			error = 'The daily target needs to be a number.';
			return;
		}
		try {
			await api.create('habits', {
				name,
				schedule,
				days: schedule === 'days' ? days : [],
				...(schedule === 'weekly' ? { target_per_week: perWeek } : {}),
				time_of_day: time,
				unit: measured && unit.trim() ? unit.trim() : null,
				target_value: measured ? targetValue : null,
				minimum: minimum.trim() || null
			});
		} catch (e) {
			error = e instanceof ApiError ? sentence(e.message) : "That didn't save. Try again in a moment.";
			return;
		}
		reset();
		adding = false;
		await invalidateAll();
	}
</script>

{#snippet strip(h: Habit)}
	<span class="flex shrink-0 items-center gap-1" role="img" aria-label="Last 7 days: {h.last7.filter((d) => d.done).length} done">
		{#each h.last7 as d (d.date)}
			<span
				class="h-2 w-2 rounded-full {d.done && !d.minimum ? 'bg-accent' : d.done ? 'border-[1.5px] border-accent' : 'bg-line'}"
				style={d.done && d.minimum ? 'background: linear-gradient(to top, var(--color-accent) 50%, transparent 50%)' : undefined}
				title={d.date}
			></span>
		{/each}
	</span>
{/snippet}

{#snippet row(h: Habit, meta: string)}
	{@const off = h.schedule === 'days' && !h.dueToday && !h.doneToday}
	<li>
		<div class="row {off ? 'opacity-55' : ''}">
			{#if h.unit}
				<!-- Same slot as the tick, so every name lines up; the number is logged on the line below. -->
				<span class="-m-2.5 flex h-11 w-11 shrink-0 items-center justify-center" aria-hidden="true">
					<span class="flex h-[22px] w-[22px] items-center justify-center rounded-full border-[1.5px] {h.doneToday ? 'border-accent bg-accent text-page' : 'border-faint'}">
						{#if h.doneToday}<Icon name="check" size={14} />{/if}
					</span>
				</span>
			{:else}
				<Check checked={h.doneToday} label="Done today: {h.name}" onclick={() => tick(h)} />
			{/if}
			<a href="/habits/{h.id}" class="flex min-h-11 min-w-0 flex-1 flex-col justify-center">
				<span class="truncate leading-snug">{h.name}</span>
				{#if meta || h.consistency !== null || h.backOnIt}
					<span class="text-xs text-muted">
						{[meta, h.consistency !== null ? `${h.consistency}% lately` : ''].filter(Boolean).join(' · ')}
						{#if h.backOnIt}<span class="text-accent">{meta || h.consistency !== null ? ' · ' : ''}Back on it</span>{/if}
					</span>
				{/if}
			</a>
			{@render strip(h)}
		</div>
		{#if h.unit && !off}
			<div class="-mt-1 pb-3 pl-9">
				<label class="flex h-10 w-fit items-center gap-1.5 rounded-xl border border-line bg-card pr-3 pl-1 focus-within:outline-2 focus-within:outline-accent">
					<input
						type="text"
						inputmode="decimal"
						class="h-full w-14 bg-transparent text-center text-base tabular-nums outline-none"
						value={h.valueToday ?? ''}
						placeholder="–"
						aria-label="{h.name} today, in {h.unit}"
						onchange={(e) => logValue(h, e.currentTarget)}
					/>
					<span class="max-w-40 truncate text-sm whitespace-nowrap text-muted">{h.target_value !== null ? `of ${fmt(h.target_value)} ` : ''}{h.unit} today</span>
				</label>
			</div>
		{/if}
		{#if h.minimum && !h.doneToday && !off}
			<div class="-mt-1 pb-3 pl-9">
				<button type="button" class="chip max-w-full" disabled={busy[h.id]} onclick={() => tick(h, true)}><span class="truncate">Did the small version: {h.minimum}</span></button>
			</div>
		{/if}
	</li>
{/snippet}

<svelte:head><title>Habits · Alfred</title></svelte:head>

<main class="page">
	<div class="flex flex-col gap-3">
		<PageHeader title="Habits" subtitle="A missed day is just a day." />
		{#if !adding}
			<button type="button" class="btn-text accent -mr-1 gap-1 self-end" onclick={() => (adding = true)}><Icon name="plus" size={18} />Add habit</button>
		{/if}
	</div>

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
				<span class="label">How often</span>
				<Segmented label="How often" options={SCHEDULES} value={schedule} onselect={(id) => (schedule = id)} />
			</div>
			{#if schedule === 'days'}
				<div class="grid grid-cols-7 gap-1.5" role="group" aria-label="Which days">
					{#each WEEK as d (d)}
						<button type="button" class="chip h-11 justify-center px-0" aria-pressed={days.includes(d)} aria-label={NAME[d]} onclick={() => toggleDay(d)}>{LETTER[d]}</button>
					{/each}
				</div>
			{:else if schedule === 'weekly'}
				<div class="flex items-center justify-between rounded-full bg-well p-1">
					<button type="button" class="flex h-11 w-11 items-center justify-center rounded-full text-muted disabled:opacity-30" aria-label="Fewer" disabled={perWeek <= 1} onclick={() => perWeek--}><Icon name="minus" size={18} /></button>
					<span class="text-sm" aria-live="polite">{perWeek} {perWeek === 1 ? 'time' : 'times'} a week</span>
					<button type="button" class="flex h-11 w-11 items-center justify-center rounded-full text-muted disabled:opacity-30" aria-label="More" disabled={perWeek >= 6} onclick={() => perWeek++}><Icon name="plus" size={18} /></button>
				</div>
			{/if}
			<div>
				<span class="label">Time of day</span>
				<Segmented label="Time of day" options={TIMES} value={time} onselect={(id) => (time = id)} />
			</div>
			<div class="flex flex-col gap-3">
				<button type="button" class="chip self-start" aria-pressed={measured} onclick={() => (measured = !measured)}>Track a number</button>
				{#if measured}
					<div class="grid grid-cols-2 gap-3">
						<label><span class="label">Unit</span><input class="field" bind:value={unit} placeholder="e.g. hours" /></label>
						<label><span class="label">Daily target (optional)</span><input class="field" inputmode="decimal" bind:value={target} placeholder="e.g. 8" /></label>
					</div>
				{/if}
			</div>
			<label><span class="label">Small version (optional)</span><input class="field" bind:value={minimum} placeholder="e.g. one page" /></label>
			{#if error}<p class="text-sm text-accent" role="alert">{error}</p>{/if}
			<div class="grid grid-cols-2 gap-3">
				<button
					type="button"
					class="btn-ghost"
					onclick={() => {
						adding = false;
						error = '';
					}}>Cancel</button
				>
				<button class="btn" disabled={!name.trim() || saving}>Add habit</button>
			</div>
		</form>
	{:else if error}
		<p class="text-sm text-accent" role="alert">{error}</p>
	{/if}

	{#if !active.length && !adding}
		<EmptyState text={'No habits yet. Say one out loud ("I want to read three times a week"), or add it here.'} />
	{/if}

	{#if daily.length}
		<Section title="Every day">
			<div class="flex flex-col gap-4">
				{#each dailyGroups as g (g.id)}
					<div>
						{#if dailyGroups.length > 1}<p class="eyebrow">{g.label}</p>{/if}
						<ul class="rows">
							{#each g.habits as h (h.id)}{@render row(h, '')}{/each}
						</ul>
					</div>
				{/each}
			</div>
		</Section>
	{/if}

	{#if setDays.length}
		<Section title="On set days">
			<ul class="rows">
				{#each setDays as h (h.id)}{@render row(h, `${dayList(h.days)}${!h.dueToday ? ' · Not today' : ''}`)}{/each}
			</ul>
		</Section>
	{/if}

	{#if weekly.length}
		<Section title="Each week">
			<ul class="rows">
				{#each weekly as h (h.id)}{@render row(h, `${Math.min(h.week.done, h.week.target)} of ${h.week.target} this week`)}{/each}
			</ul>
		</Section>
	{/if}

	{#if resting.length}
		<Section title="Paused">
			<ul class="rows">{#each resting as h (h.id)}<li><a href="/habits/{h.id}" class="row text-muted"><span class="min-w-0 flex-1 truncate">{h.name}</span><Icon name="right" size={18} class="shrink-0 text-faint" /></a></li>{/each}</ul>
		</Section>
	{/if}
</main>
