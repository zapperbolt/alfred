<script lang="ts">
	import { goto, invalidateAll } from '$app/navigation';
	import { api, ApiError } from '$lib/client/api';
	import { shortDate } from '$lib/dates';
	import { heatGrid } from '$lib/heatgrid';
	import Icon from '$lib/components/ui/Icon.svelte';
	import PageHeader from '$lib/components/ui/PageHeader.svelte';
	import Section from '$lib/components/ui/Section.svelte';
	import Segmented from '$lib/components/ui/Segmented.svelte';
	import { dayList, fmt, LETTER, NAME, readNumber, SCHEDULES, sentence, TIMES, WEEK } from '../words';

	let { data } = $props();
	const h = $derived(data.habit);
	const grid = $derived(heatGrid(data.logDates, data.today, 12));
	const ROW_LETTERS = WEEK.map((d) => LETTER[d]);

	let error = $state('');
	let confirming = $state(false);
	// "Set days" chosen but no day picked yet: held here until a day is chosen.
	let pendingDays = $state(false);
	let measuring = $state(false);
	const schedule = $derived(pendingDays ? 'days' : h.schedule);
	const showMeasure = $derived(measuring || !!h.unit || h.target_value !== null);

	const cadence = $derived(
		h.schedule === 'daily' ? 'Every day' : h.schedule === 'days' ? dayList(h.days) : `${h.target_per_week} ${h.target_per_week === 1 ? 'time' : 'times'} a week`
	);
	const subtitle = $derived([cadence, h.consistency !== null ? `${h.consistency}% lately` : '', h.active ? '' : 'Paused'].filter(Boolean).join(' · '));

	async function save(body: Record<string, unknown>) {
		error = '';
		try {
			await api.patch('habits', h.id, body);
		} catch (e) {
			error = e instanceof ApiError ? sentence(e.message) : "That didn't save. Try again in a moment.";
		}
		await invalidateAll();
	}
	function setSchedule(id: string) {
		if (id === 'days') {
			if (h.days.length) void save({ schedule: 'days', days: h.days });
			else pendingDays = true;
			return;
		}
		pendingDays = false;
		void save(id === 'weekly' ? { schedule: 'weekly', target_per_week: h.schedule === 'daily' || h.target_per_week > 6 ? 3 : h.target_per_week } : { schedule: 'daily' });
	}
	function toggleDay(d: number) {
		const current = schedule === 'days' && !pendingDays ? h.days : [];
		const next = current.includes(d) ? current.filter((x) => x !== d) : [...current, d];
		if (!next.length) {
			error = 'Keep at least one day, or choose another schedule.';
			return;
		}
		pendingDays = false;
		void save({ schedule: 'days', days: next });
	}
	function saveNumber(field: 'target_value', input: HTMLInputElement) {
		const n = readNumber(input.value);
		if (n === undefined) {
			error = 'That needs to be a number.';
			input.value = h[field] === null ? '' : String(h[field]);
			return;
		}
		void save({ [field]: n });
	}
	function saveName(input: HTMLInputElement) {
		const name = input.value.trim();
		if (!name) {
			input.value = h.name;
			return;
		}
		if (name !== h.name) void save({ name });
	}
	async function remove() {
		try {
			await api.remove('habits', h.id);
			await goto('/habits');
		} catch (e) {
			error = e instanceof ApiError ? sentence(e.message) : "That didn't delete. Try again in a moment.";
		}
	}
</script>

<svelte:head><title>{h.name} · Alfred</title></svelte:head>

<main class="page">
	<PageHeader title={h.name} {subtitle} back={{ href: '/habits', label: 'Habits' }} />

	<Section title="Last 12 weeks" card>
		<!-- One grid for the day letters and the 12 week columns, so every cell is square and the gaps are even both ways. -->
		<div
			class="grid max-w-[22rem] grid-flow-col grid-cols-[auto_repeat(12,minmax(0,1fr))] grid-rows-7 gap-1"
			role="img"
			aria-label="{data.logDates.length} days done in the last 12 weeks"
		>
			{#each ROW_LETTERS as d, i (i)}<span class="flex items-center pr-1 text-[0.625rem] leading-none text-muted" aria-hidden="true">{d}</span>{/each}
			{#each grid as week, w (w)}
				{#each week as c (c.date)}
					<span class="block aspect-square rounded-[3px] {c.future ? 'bg-transparent' : c.done ? 'bg-accent' : 'bg-well'}" title={c.date}></span>
				{/each}
			{/each}
		</div>
		<p class="text-sm text-muted">
			{h.consistency !== null ? `Done ${h.consistency}% of the time lately.` : 'A few more days and a share of recent days shows here.'}
			{#if h.backOnIt}<span class="text-accent">Back on it.</span>{/if}
		</p>
	</Section>

	{#if h.unit && data.values.length}
		<Section title="Recent">
			<ul class="rows">
				{#each data.values as v (v.date)}
					<li class="row justify-between text-sm">
						<span class="text-muted">{shortDate(v.date)}</span>
						<span class="tabular-nums">{fmt(v.value)}{#if h.target_value !== null}<span class="text-muted"> / {fmt(h.target_value)}</span>{/if} <span class="text-muted">{h.unit}</span></span>
					</li>
				{/each}
			</ul>
		</Section>
	{/if}

	<Section title="Settings" card>
		<label><span class="label">Name</span><input class="field" value={h.name} onchange={(e) => saveName(e.currentTarget)} /></label>
		<div>
			<span class="label">How often</span>
			<div class="flex flex-col gap-3">
			<Segmented label="How often" options={SCHEDULES} value={schedule} onselect={setSchedule} />
			{#if schedule === 'days'}
				<div class="grid grid-cols-7 gap-1.5" role="group" aria-label="Which days">
					{#each WEEK as d (d)}
						<button
							type="button"
							class="chip h-11 justify-center px-0"
							aria-pressed={!pendingDays && h.days.includes(d)}
							aria-label={NAME[d]}
							onclick={() => toggleDay(d)}>{LETTER[d]}</button
						>
					{/each}
				</div>
				{#if pendingDays}<p class="text-sm text-muted">Pick the days it's for.</p>{/if}
			{:else if schedule === 'weekly'}
				<div class="flex items-center justify-between rounded-full bg-well p-1">
					<button
						type="button"
						class="flex h-11 w-11 items-center justify-center rounded-full text-muted disabled:opacity-30"
						aria-label="Fewer"
						disabled={h.target_per_week <= 1}
						onclick={() => save({ target_per_week: h.target_per_week - 1 })}><Icon name="minus" size={18} /></button
					>
					<span class="text-sm" aria-live="polite">{h.target_per_week} {h.target_per_week === 1 ? 'time' : 'times'} a week</span>
					<button
						type="button"
						class="flex h-11 w-11 items-center justify-center rounded-full text-muted disabled:opacity-30"
						aria-label="More"
						disabled={h.target_per_week >= 6}
						onclick={() => save({ target_per_week: h.target_per_week + 1 })}><Icon name="plus" size={18} /></button
					>
				</div>
			{/if}
			</div>
		</div>
		<div>
			<span class="label">Time of day</span>
			<Segmented label="Time of day" options={TIMES} value={h.time_of_day} onselect={(id) => save({ time_of_day: id })} />
		</div>
		{#if showMeasure}
			<div class="grid grid-cols-2 gap-3">
				<label><span class="label">Unit</span><input class="field" value={h.unit ?? ''} placeholder="e.g. hours" onchange={(e) => save({ unit: e.currentTarget.value.trim() || null })} /></label>
				<label
					><span class="label">Daily target</span><input
						class="field"
						inputmode="decimal"
						value={h.target_value ?? ''}
						placeholder="Optional"
						onchange={(e) => saveNumber('target_value', e.currentTarget)}
					/></label
				>
			</div>
			{#if h.unit || h.target_value !== null}
				<button
					type="button"
					class="btn-text -ml-1 self-start"
					onclick={() => {
						measuring = false;
						void save({ unit: null, target_value: null });
					}}>Stop tracking a number</button
				>
			{/if}
		{:else}
			<button type="button" class="chip self-start" onclick={() => (measuring = true)}>Track a number</button>
		{/if}
		<label><span class="label">Small version</span><input class="field" value={h.minimum ?? ''} placeholder="e.g. one page" onchange={(e) => save({ minimum: e.currentTarget.value.trim() || null })} /></label>
		{#if data.goals.length}
			<label
				><span class="label">Goal</span>
				<select class="field" value={h.goal_id ?? ''} onchange={(e) => save({ goal_id: e.currentTarget.value || null })}>
					<option value="">None</option>
					{#each data.goals as g (g.id)}<option value={g.id}>{g.title}</option>{/each}
				</select>
			</label>
		{/if}
		{#if error}<p class="text-sm text-accent" role="alert">{error}</p>{/if}
		<div class="flex flex-wrap gap-2">
			<button type="button" class="chip" onclick={() => save({ active: h.active ? 0 : 1 })}>{h.active ? 'Pause this habit' : 'Bring it back'}</button>
			{#if h.goal_id}<a class="chip" href="/goals/{h.goal_id}">Open goal</a>{/if}
			{#if h.source_capture_id}<a class="chip" href="/inbox/{h.source_capture_id}">Where it came from</a>{/if}
			{#if confirming}
				<button type="button" class="chip on" onclick={remove}>Delete for good</button>
				<button type="button" class="chip" onclick={() => (confirming = false)}>Keep it</button>
			{:else}
				<button type="button" class="chip" onclick={() => (confirming = true)}>Delete</button>
			{/if}
		</div>
		{#if confirming}<p class="text-sm text-muted">This removes the habit and every day you ticked. Pausing keeps them.</p>{/if}
	</Section>

	{#if data.notes.length}
		<Section title="Notes">
			<ul class="rows">{#each data.notes as n (n.date)}<li class="row items-baseline text-sm"><span class="w-24 shrink-0 text-muted">{shortDate(n.date)}</span><span class="min-w-0 flex-1 break-words">{n.note}</span></li>{/each}</ul>
		</Section>
	{/if}
</main>
