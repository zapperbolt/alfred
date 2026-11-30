<script lang="ts">
	// A bar only when a goal is a number (save £2,000, weigh 72 kg). A goal like
	// "see abs" shows its milestones and how steady its habits have been instead.
	import { invalidateAll } from '$app/navigation';
	import { api, ApiError } from '$lib/client/api';
	import DatePicker from '$lib/components/ui/DatePicker.svelte';
	import EmptyState from '$lib/components/ui/EmptyState.svelte';
	import Icon from '$lib/components/ui/Icon.svelte';
	import PageHeader from '$lib/components/ui/PageHeader.svelte';
	import Section from '$lib/components/ui/Section.svelte';
	import { withUnit, fmt, readNumber, sentence } from '../habits/words';

	let { data } = $props();
	type Goal = (typeof data.goals)[number];

	let adding = $state(false);
	let error = $state('');
	let title = $state('');
	let why = $state('');
	let targetDate = $state('');
	let measured = $state(false);
	let unit = $state('');
	let start = $state('');
	let target = $state('');

	const active = $derived(data.goals.filter((g) => g.status === 'active'));
	const others = $derived(data.goals.filter((g) => g.status !== 'active'));
	const STATUS: Record<string, string> = { paused: 'Paused', done: 'Done', dropped: 'Set aside' };

	function plainLine(g: Goal): string {
		const parts: string[] = [];
		if (g.milestones.length) parts.push(`${g.milestones.filter((m) => m.done).length} of ${g.milestones.length} milestones`);
		const habits = data.habitsByGoal[g.id] ?? [];
		const known = habits.filter((h) => h.consistency !== null) as { name: string; consistency: number }[];
		if (habits.length === 1) parts.push(known.length ? `${habits[0].name} ${known[0].consistency}% lately` : habits[0].name);
		else if (habits.length > 1)
			parts.push(known.length ? `${habits.length} habits, ${Math.round(known.reduce((a, h) => a + h.consistency, 0) / known.length)}% lately` : `${habits.length} habits`);
		return parts.join(' · ');
	}

	function reset() {
		title = why = targetDate = unit = start = target = '';
		measured = false;
	}
	let saving = $state(false);
	async function add() {
		if (saving) return;
		saving = true;
		try {
			await addGoal();
		} finally {
			saving = false;
		}
	}
	async function addGoal() {
		error = '';
		if (!title.trim()) return;
		const startValue = measured ? readNumber(start) : null;
		const targetValue = measured ? readNumber(target) : null;
		if (startValue === undefined || targetValue === undefined) {
			error = 'Start and target need to be numbers.';
			return;
		}
		if (measured && targetValue === null) {
			error = 'Add a target number to measure it, or turn measuring off.';
			return;
		}
		try {
			await api.create('goals', {
				title: title.trim(),
				why: why.trim(),
				target_date: targetDate || null,
				unit: measured ? unit.trim() || null : null,
				start_value: startValue,
				target_value: targetValue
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

<svelte:head><title>Goals · Alfred</title></svelte:head>

<main class="page">
	<div class="flex flex-col gap-3">
		<PageHeader title="Goals" subtitle="What you're working towards." back={{ href: '/more', label: 'More' }} />
		{#if !adding}
			<button type="button" class="btn-text accent -mr-1 gap-1 self-end" onclick={() => (adding = true)}><Icon name="plus" size={18} />Add goal</button>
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
			<h2>New goal</h2>
			<label><span class="label">Goal</span><input class="field" bind:value={title} placeholder="e.g. Save for a trip" /></label>
			<label><span class="label">Why it matters (optional)</span><input class="field" bind:value={why} placeholder="A line for the days it feels far off" /></label>
			<div><span class="label">Target date (optional)</span><DatePicker bind:value={targetDate} today={data.today} /></div>
			<div class="flex flex-col gap-3">
				<button type="button" class="chip self-start" aria-pressed={measured} onclick={() => (measured = !measured)}>Can you measure it?</button>
				{#if measured}
					<div class="grid grid-cols-3 gap-3">
						<label><span class="label">Unit</span><input class="field" bind:value={unit} placeholder="£, kg" /></label>
						<label><span class="label">Start</span><input class="field" inputmode="decimal" bind:value={start} placeholder="0" /></label>
						<label><span class="label">Target</span><input class="field" inputmode="decimal" bind:value={target} placeholder="2000" /></label>
					</div>
				{/if}
			</div>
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
				<button class="btn" disabled={!title.trim() || saving}>Add goal</button>
			</div>
		</form>
	{/if}

	{#if active.length}
		<ul class="flex flex-col gap-3">
			{#each active as g (g.id)}
				{@const line = g.measured ? '' : plainLine(g)}
				<li>
					<a href="/goals/{g.id}" class="card flex flex-col gap-2">
						<span class="leading-snug font-semibold break-words">{g.title}</span>
						{#if g.why}<span class="truncate text-sm text-muted">{g.why}</span>{/if}
						{#if g.measured}
							<span class="mt-1 flex items-baseline justify-between gap-3 text-sm">
								<span class="tabular-nums">
									{#if g.current !== null}{withUnit(g.current, g.unit)}{:else if g.start_value !== null}{withUnit(g.start_value, g.unit)}{:else}–{/if}
									<span class="text-muted">→ {withUnit(g.target_value ?? 0, g.unit)}</span>
								</span>
								{#if g.current === null}<span class="text-xs text-muted">No readings yet</span>{/if}
							</span>
							{#if g.progress !== null}
								<span class="block h-1 overflow-hidden rounded-full bg-well" role="img" aria-label="{Math.round(g.progress * 100)}% of the way">
									<span class="block h-full rounded-full bg-accent" style="width: {Math.round(g.progress * 100)}%"></span>
								</span>
							{/if}
						{:else if line}
							<span class="text-sm text-muted">{line}</span>
						{/if}
					</a>
				</li>
			{/each}
		</ul>
	{:else if !adding}
		<EmptyState text="No goals yet. Say what you're working towards, or add one here." />
	{/if}

	{#if others.length}
		<Section title="Paused, done and set aside">
			<ul class="rows">
				{#each others as g (g.id)}
					<li><a href="/goals/{g.id}" class="row justify-between"><span class="min-w-0 truncate text-muted">{g.title}</span><span class="shrink-0 text-xs text-muted">{STATUS[g.status]}</span></a></li>
				{/each}
			</ul>
		</Section>
	{/if}
</main>
