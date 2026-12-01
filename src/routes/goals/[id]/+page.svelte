<script lang="ts">
	import { goto, invalidateAll } from '$app/navigation';
	import { api, ApiError } from '$lib/client/api';
	import { shortDate } from '$lib/dates';
	import Check from '$lib/components/ui/Check.svelte';
	import DatePicker from '$lib/components/ui/DatePicker.svelte';
	import Icon from '$lib/components/ui/Icon.svelte';
	import PageHeader from '$lib/components/ui/PageHeader.svelte';
	import Section from '$lib/components/ui/Section.svelte';
	import { fmt, readNumber, sentence, withUnit } from '../../habits/words';

	let { data } = $props();
	const g = $derived(data.goal);

	let error = $state('');
	let step = $state('');
	let reading = $state('');
	let note = $state('');
	let startFrom = $state('');
	let measuring = $state(false);
	let confirming = $state(false);
	const showMeasure = $derived(g.measured || measuring);

	async function act(p: Promise<unknown>) {
		error = '';
		try {
			await p;
		} catch (e) {
			error = e instanceof ApiError ? sentence(e.message) : "That didn't save. Try again in a moment.";
			await invalidateAll();
			return false;
		}
		await invalidateAll();
		return true;
	}
	const save = (body: Record<string, unknown>) => act(api.patch('goals', g.id, body));
	function saveNumber(field: 'start_value' | 'target_value', input: HTMLInputElement) {
		const n = readNumber(input.value);
		const restore = () => (input.value = g[field] === null ? '' : String(g[field]));
		if (n === undefined) {
			error = 'That needs to be a number.';
			restore();
			return;
		}
		if (field === 'target_value' && n === null && g.measured) {
			error = 'A measured goal needs a target. To stop measuring, use “Stop measuring”.';
			restore();
			return;
		}
		void save({ [field]: n });
	}
	function saveTitle(input: HTMLInputElement) {
		const title = input.value.trim();
		if (!title) {
			input.value = g.title;
			return;
		}
		if (title !== g.title) void save({ title });
	}
	// The task list opens on the tab that actually holds the task.
	const taskTab = (t: { status: string; due_date: string | null }) =>
		t.status === 'done' ? 'done' : t.status === 'doing' || (t.due_date && t.due_date <= data.today) ? 'today' : t.due_date ? 'upcoming' : 'anytime';

	// Milestones
	const toggle = (i: number) => save({ milestones: g.milestones.map((m, j) => (j === i ? { ...m, done: !m.done } : m)) });
	const removeStep = (i: number) => save({ milestones: g.milestones.filter((_, j) => j !== i) });
	async function addStep() {
		if (!step.trim()) return;
		if (await save({ milestones: [...g.milestones, { text: step.trim(), done: false }] })) step = '';
	}

	// Readings
	async function addReading() {
		const value = readNumber(reading);
		if (value === undefined || value === null) {
			error = 'A reading needs to be a number.';
			return;
		}
		if (await act(api.post(`/api/goals/${g.id}/log`, { value, note: note.trim() || null, date: data.today }))) {
			reading = '';
			note = '';
		}
	}
	async function removeReading(id: string) {
		await act(
			fetch(`/api/goal-log/${id}`, { method: 'DELETE' }).then((r) => {
				if (!r.ok) throw new Error();
			})
		);
	}
	async function setStart() {
		const n = readNumber(startFrom);
		if (n === undefined || n === null) {
			error = 'That needs to be a number.';
			return;
		}
		if (await save({ start_value: n })) startFrom = '';
	}

	async function remove() {
		try {
			await api.remove('goals', g.id);
			await goto('/goals');
		} catch (e) {
			error = e instanceof ApiError ? sentence(e.message) : "That didn't delete. Try again in a moment.";
		}
	}

	// A small line of readings: plain SVG, no library.
	const W = 320;
	const H = 120;
	const PAD = 10;
	const chart = $derived.by(() => {
		const log = g.log;
		if (log.length < 2) return null;
		const values = log.map((l) => l.value);
		const ys = [...values, ...(g.target_value !== null ? [g.target_value] : []), ...(g.start_value !== null ? [g.start_value] : [])];
		let lo = Math.min(...ys);
		let hi = Math.max(...ys);
		if (lo === hi) {
			lo -= 1;
			hi += 1;
		}
		const times = log.map((l) => Date.parse(`${l.date}T12:00:00Z`));
		const t0 = times[0];
		const span = times[times.length - 1] - t0;
		const x = (i: number) => PAD + (span ? (times[i] - t0) / span : i / (log.length - 1)) * (W - 2 * PAD);
		const y = (v: number) => PAD + (1 - (v - lo) / (hi - lo)) * (H - 2 * PAD);
		const pts = log.map((l, i) => ({ x: x(i), y: y(l.value) }));
		return {
			points: pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' '),
			last: pts[pts.length - 1],
			targetY: g.target_value !== null ? y(g.target_value) : null,
			label: `${log.length} readings from ${shortDate(log[0].date)} to ${shortDate(log[log.length - 1].date)}: ${withUnit(values[0], g.unit)} to ${withUnit(values[values.length - 1], g.unit)}${g.target_value !== null ? `, aiming for ${withUnit(g.target_value, g.unit)}` : ''}.`
		};
	});

	const doneSteps = $derived(g.milestones.filter((m) => m.done).length);
</script>

<svelte:head><title>{g.title} · Alfred</title></svelte:head>

<main class="page">
	<PageHeader title={g.title} subtitle={g.why || undefined} back={{ href: '/goals', label: 'Goals' }} />

	<!-- Who you're becoming (coach senate D13): one line in your words, shown on Today and Progress. -->
	<label class="card flex flex-col gap-1.5">
		<span class="label">Who are you becoming?</span>
		<input
			class="field serif text-lg"
			value={g.identity ?? ''}
			maxlength="120"
			placeholder="e.g. Someone who shows up, even on late nights"
			onchange={(e) => save({ identity: e.currentTarget.value.trim() || null })}
		/>
		<span class="text-xs text-muted">Up to three of these show at the top of Today.</span>
	</label>

	{#if g.measured}
		<Section card>
			<div class="flex items-end justify-between gap-4">
				<div class="flex flex-col">
					<span class="eyebrow">Now</span>
					<span class="serif text-4xl leading-tight tabular-nums">{g.current !== null ? withUnit(g.current, g.unit) : '–'}</span>
				</div>
				<div class="flex flex-col items-end text-sm">
					<span class="eyebrow">Aiming for</span>
					<span class="tabular-nums">{withUnit(g.target_value ?? 0, g.unit)}</span>
				</div>
			</div>
			{#if g.progress !== null}
				<span class="block h-1 overflow-hidden rounded-full bg-well" role="img" aria-label="{Math.round(g.progress * 100)}% of the way">
					<span class="block h-full rounded-full bg-accent" style="width: {Math.round(g.progress * 100)}%"></span>
				</span>
			{/if}
			{#if g.start_value !== null}<p class="text-xs text-muted">Started at {withUnit(g.start_value, g.unit)}</p>{/if}
			{#if chart}
				<svg viewBox="0 0 {W} {H}" class="h-auto w-full" role="img" aria-label={chart.label}>
					{#if chart.targetY !== null}
						<line x1={PAD} x2={W - PAD} y1={chart.targetY} y2={chart.targetY} stroke="var(--color-faint)" stroke-width="1" stroke-dasharray="3 4" />
					{/if}
					<polyline points={chart.points} fill="none" stroke="var(--color-accent)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
					<circle cx={chart.last.x} cy={chart.last.y} r="3.5" fill="var(--color-accent)" />
				</svg>
			{/if}

			{#if g.start_value === null}
				<form
					class="flex flex-col gap-2"
					onsubmit={(e) => {
						e.preventDefault();
						void setStart();
					}}
				>
					<span class="label">Where are you starting from?</span>
					<div class="flex gap-2">
						<input class="field flex-1" inputmode="decimal" bind:value={startFrom} placeholder={g.unit ? `In ${g.unit}` : 'A number'} aria-label="Starting value" />
						<button class="btn-ghost" disabled={!startFrom.trim()}>Save</button>
					</div>
				</form>
			{/if}

			<form
				class="flex flex-col gap-2"
				onsubmit={(e) => {
					e.preventDefault();
					void addReading();
				}}
			>
				<span class="label">Add reading</span>
				<div class="flex gap-2">
					<input class="field w-28 shrink-0" inputmode="decimal" bind:value={reading} placeholder={g.unit ?? 'Value'} aria-label="Reading{g.unit ? ` in ${g.unit}` : ''}" />
					<input class="field min-w-0 flex-1" bind:value={note} placeholder="Note" aria-label="Note" />
					<button class="btn-ghost w-12 shrink-0 px-0" disabled={!reading.trim()} aria-label="Add reading"><Icon name="plus" /></button>
				</div>
			</form>
		</Section>

		{#if g.log.length}
			<Section title="Readings">
				<ul class="rows">
					{#each [...g.log].reverse() as l (l.id)}
						<li class="row">
							<span class="w-24 shrink-0 text-sm text-muted">{shortDate(l.date)}</span>
							<span class="flex min-w-0 flex-1 flex-col">
								<span class="tabular-nums">{withUnit(l.value, g.unit)}</span>
								{#if l.note}<span class="truncate text-xs text-muted">{l.note}</span>{/if}
							</span>
							<button
								type="button"
								class="-mr-2.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-faint hover:bg-well hover:text-ink"
								aria-label="Remove reading from {shortDate(l.date)}"
								onclick={() => removeReading(l.id)}><Icon name="x" size={18} /></button
							>
						</li>
					{/each}
				</ul>
			</Section>
		{/if}
	{/if}

	<Section title="Milestones">
		{#if g.milestones.length}
			{#if !g.measured}<p class="-mt-2 text-sm text-muted">{doneSteps} of {g.milestones.length} done</p>{/if}
			<ul class="rows">
				{#each g.milestones as m, i (i)}
					<li class="row">
						<Check square checked={m.done} label="Milestone: {m.text}" onclick={() => toggle(i)} />
						<span class="min-w-0 flex-1 leading-snug break-words {m.done ? 'text-muted line-through' : ''}">{m.text}</span>
						<button
							type="button"
							class="-mr-2.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-faint hover:bg-well hover:text-ink"
							aria-label="Remove milestone {m.text}"
							onclick={() => removeStep(i)}><Icon name="x" size={18} /></button
						>
					</li>
				{/each}
			</ul>
		{/if}
		<form
			class="flex gap-2"
			onsubmit={(e) => {
				e.preventDefault();
				void addStep();
			}}
		>
			<input class="field flex-1" bind:value={step} placeholder="Add a milestone" aria-label="New milestone" />
			<button class="btn-ghost w-12 px-0" disabled={!step.trim()} aria-label="Add milestone"><Icon name="plus" /></button>
		</form>
	</Section>

	{#if g.habits.length}
		<Section title="Habits">
			<ul class="rows">
				{#each g.habits as h (h.id)}
					<li class="row">
						{#if h.active}
							<Check checked={h.doneToday} label="Done today: {h.name}" onclick={() => act(api.toggleHabit(h.id, data.today))} />
						{:else}
							<!-- Keeps paused names in line with the ones that have a checkbox. -->
							<span class="w-6 shrink-0" aria-hidden="true"></span>
						{/if}
						<a href="/habits/{h.id}" class="flex min-h-11 min-w-0 flex-1 flex-col justify-center {h.active ? '' : 'text-muted'}">
							<span class="truncate leading-snug">{h.name}</span>
							{#if !h.active}<span class="text-xs">Paused</span>{:else if h.consistency !== null}<span class="text-xs text-muted">{h.consistency}% lately</span>{/if}
						</a>
					</li>
				{/each}
			</ul>
		</Section>
	{/if}

	{#if g.tasks.length}
		<Section title="Tasks">
			<ul class="rows">
				{#each g.tasks as t (t.id)}
					<li>
						<a href="/tasks?open={t.id}&f={taskTab(t)}" class="row {t.status === 'done' ? 'text-muted line-through' : ''}"
							><span class="min-w-0 flex-1 truncate">{t.title}</span>{#if t.due_date && t.status !== 'done'}<span class="shrink-0 text-xs text-muted">{shortDate(t.due_date)}</span>{/if}</a
						>
					</li>
				{/each}
			</ul>
		</Section>
	{/if}

	<Section title="About this goal" card>
		<label><span class="label">Goal</span><input class="field" value={g.title} onchange={(e) => saveTitle(e.currentTarget)} /></label>
		<label
			><span class="label">Why it matters</span><textarea class="field min-h-20" value={g.why} placeholder="A line for the days it feels far off" onchange={(e) => save({ why: e.currentTarget.value })}
			></textarea></label
		>
		<label
			><span class="label">Details</span><textarea class="field" value={g.details} placeholder="Anything else worth keeping" onchange={(e) => save({ details: e.currentTarget.value })}></textarea></label
		>
		<div><span class="label">Target date</span><DatePicker value={g.target_date ?? ''} today={data.today} onchange={(v) => save({ target_date: v || null })} /></div>
		{#if showMeasure}
			<div class="grid grid-cols-3 gap-3">
				<label><span class="label">Unit</span><input class="field" value={g.unit ?? ''} placeholder="£, kg" onchange={(e) => save({ unit: e.currentTarget.value.trim() || null })} /></label>
				<label
					><span class="label">Start</span><input
						class="field"
						inputmode="decimal"
						value={g.start_value ?? ''}
						placeholder="Optional"
						onchange={(e) => saveNumber('start_value', e.currentTarget)}
					/></label
				>
				<label
					><span class="label">Target</span><input class="field" inputmode="decimal" value={g.target_value ?? ''} onchange={(e) => saveNumber('target_value', e.currentTarget)} /></label
				>
			</div>
			{#if g.measured}
				<button
					type="button"
					class="btn-text -ml-1 self-start"
					onclick={() => {
						measuring = false;
						void save({ target_value: null });
					}}>Stop measuring</button
				>
			{/if}
		{:else}
			<button type="button" class="chip self-start" onclick={() => (measuring = true)}>Add a measurement</button>
		{/if}
		<div class="flex flex-wrap gap-2">
			{#if g.status === 'active'}
				<button type="button" class="chip" onclick={() => save({ status: 'done' })}>Done</button>
				<button type="button" class="chip" onclick={() => save({ status: 'paused' })}>Pause</button>
				<button type="button" class="chip" onclick={() => save({ status: 'dropped' })}>Set aside</button>
			{:else}
				<span class="flex h-9 items-center pr-1 text-sm text-muted">{g.status === 'done' ? 'Done' : g.status === 'paused' ? 'Paused' : 'Set aside'}</span>
				<button type="button" class="chip" onclick={() => save({ status: 'active' })}>Pick it back up</button>
			{/if}
		</div>
		<div class="flex flex-wrap gap-2">
			{#if g.source_capture_id}<a class="chip" href="/inbox/{g.source_capture_id}">Where it came from</a>{/if}
			{#if confirming}
				<button type="button" class="chip on" onclick={remove}>Delete for good</button>
				<button type="button" class="chip" onclick={() => (confirming = false)}>Keep it</button>
			{:else}
				<button type="button" class="chip" onclick={() => (confirming = true)}>Delete</button>
			{/if}
		</div>
		{#if confirming}<p class="text-sm text-muted">This removes the goal, its milestones and readings. Setting it aside keeps them.</p>{/if}
	</Section>

	{#if error}
		<p class="toast" role="alert">{error}<button type="button" onclick={() => (error = '')}>OK</button></p>
	{/if}
</main>
