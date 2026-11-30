<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { api, ApiError } from '$lib/client/api';
	import { quickDates, shortDate } from '$lib/dates';
	import Check from '$lib/components/ui/Check.svelte';
	import DatePicker from '$lib/components/ui/DatePicker.svelte';
	import EmptyState from '$lib/components/ui/EmptyState.svelte';
	import Icon from '$lib/components/ui/Icon.svelte';
	import PageHeader from '$lib/components/ui/PageHeader.svelte';
	import Section from '$lib/components/ui/Section.svelte';
	import Segmented from '$lib/components/ui/Segmented.svelte';

	let { data } = $props();
	const FILTERS = [
		{ id: 'today', label: 'Today', href: '?f=today' },
		{ id: 'upcoming', label: 'Upcoming', href: '?f=upcoming' },
		{ id: 'anytime', label: 'Anytime', href: '?f=anytime' },
		{ id: 'done', label: 'Done', href: '?f=done' }
	];
	const EMPTY: Record<string, string> = {
		today: 'Nothing due today. Enjoy the space.',
		upcoming: 'Nothing scheduled ahead.',
		anytime: 'No someday tasks.',
		done: 'Finished tasks show up here.'
	};
	const REPEATS = [
		{ id: '', label: 'Never' },
		{ id: 'daily', label: 'Every day' },
		{ id: 'weekdays', label: 'Weekdays' },
		{ id: 'weekly', label: 'Weekly' },
		{ id: 'monthly', label: 'Monthly' }
	];
	const REPEAT_WORD: Record<string, string> = { daily: 'Every day', weekdays: 'Weekdays', weekly: 'Weekly', monthly: 'Monthly' };
	const ESTIMATES = [15, 30, 45, 60, 90, 120, 180];

	let byProject = $state(false);
	let openId = $state<string | null>(null);
	let undo = $state<{ id: string; status: string } | null>(null);
	let dropped = $state<{ id: string; title: string } | null>(null);
	let dropTimer: ReturnType<typeof setTimeout> | undefined;
	let error = $state('');
	let adding = $state(false);
	let newTitle = $state('');
	let newDue = $state('');
	let newSub = $state('');
	$effect(() => {
		if (data.open) openId = data.open;
	});

	type Task = (typeof data.tasks)[number];
	const q = $derived(quickDates(data.today));
	const overdue = $derived(data.overdue.filter((t) => t.id !== dropped?.id));
	const main = $derived.by(() => {
		const before = new Set(data.overdue.map((t) => t.id));
		return data.tasks.filter((t) => !before.has(t.id) && t.id !== dropped?.id);
	});
	const groups = $derived.by(() => {
		if (!byProject) return [{ name: '', tasks: main }];
		const m = new Map<string, Task[]>();
		for (const t of main) m.set(t.project ?? 'No project', [...(m.get(t.project ?? 'No project') ?? []), t]);
		return [...m].map(([name, tasks]) => ({ name, tasks }));
	});

	const estimate = (m: number) => (m < 60 ? `${m}m` : m % 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m / 60}h`);
	function meta(t: Task): string {
		const bits: string[] = [];
		if (t.repeat) bits.push(REPEAT_WORD[t.repeat]);
		if (t.subtasks.length) bits.push(`${t.subtasks.filter((s) => s.done).length}/${t.subtasks.length}`);
		if (t.estimate_min) bits.push(estimate(t.estimate_min));
		return bits.join(' · ');
	}

	async function act(p: Promise<unknown>) {
		error = '';
		try {
			await p;
		} catch (e) {
			error = e instanceof ApiError ? e.message : 'That did not save.';
		}
		await invalidateAll();
	}
	function toggle(t: Task) {
		undo = { id: t.id, status: t.status };
		setTimeout(() => (undo?.id === t.id ? (undo = null) : null), 5000);
		return act(api.patch('tasks', t.id, { status: t.status === 'done' ? 'todo' : 'done' }));
	}
	const save = (t: Task, field: string, value: unknown) => act(api.patch('tasks', t.id, { [field]: value === '' ? null : value }));
	const setSubtasks = (t: Task, subtasks: Task['subtasks']) => act(api.patch('tasks', t.id, { subtasks }));
	function addSub(t: Task) {
		if (!newSub.trim()) return;
		const subs = [...t.subtasks, { text: newSub.trim(), done: false }];
		newSub = '';
		return setSubtasks(t, subs);
	}

	// Dropping waits a few seconds before deleting, so Undo simply cancels it.
	function commitDrop() {
		clearTimeout(dropTimer);
		const d = dropped;
		dropped = null;
		if (d) void act(api.remove('tasks', d.id));
	}
	function drop(t: Task) {
		if (dropped) commitDrop();
		dropped = { id: t.id, title: t.title };
		dropTimer = setTimeout(commitDrop, 5000);
	}
	function undoDrop() {
		clearTimeout(dropTimer);
		dropped = null;
	}

	async function add() {
		if (!newTitle.trim()) return;
		await act(api.create('tasks', { title: newTitle, due_date: newDue || null }));
		newTitle = '';
		newDue = '';
		adding = false;
	}
</script>

<svelte:head><title>Tasks · Alfred</title></svelte:head>

{#snippet taskRow(t: Task, before: boolean)}
	<li class="py-1">
		<div class="row">
			<Check checked={t.status === 'done'} label="{t.status === 'done' ? 'Reopen' : 'Complete'} {t.title}" onclick={() => toggle(t)} />
			<button type="button" class="flex min-h-11 flex-1 flex-col justify-center text-left" onclick={() => (openId = openId === t.id ? null : t.id)}>
				<span class="leading-snug {t.status === 'done' ? 'text-muted line-through' : ''}">{t.title}</span>
				{#if meta(t)}<span class="text-xs text-muted">{meta(t)}</span>{/if}
				{#if t.hold && t.status !== 'done'}<span class="text-xs text-accent">Holding you to it</span>{/if}
				{#if t.postponed >= 3 && t.status !== 'done'}<span class="text-xs text-accent">Moved {t.postponed} times</span>{/if}
			</button>
			{#if t.priority === 'high'}<span class="h-2 w-2 rounded-full bg-accent" title="High priority"></span>{/if}
			{#if t.due_date}<span class="text-xs text-muted">{shortDate(t.due_date)}</span>{/if}
		</div>
		{#if before && openId !== t.id}
			<div class="no-scrollbar flex gap-2 overflow-x-auto pb-3 pl-9">
				<button type="button" class="chip" onclick={() => save(t, 'due_date', q.today)}>Today</button>
				<button type="button" class="chip" onclick={() => save(t, 'due_date', q.tomorrow)}>Tomorrow</button>
				<button type="button" class="chip" onclick={() => save(t, 'due_date', null)}>Someday</button>
				<button type="button" class="chip" onclick={() => drop(t)}>Drop</button>
			</div>
		{/if}
		{#if openId === t.id}
			<div class="flex flex-col gap-4 pb-4 pl-9">
				<label><span class="label">Title</span><input class="field" value={t.title} onchange={(e) => save(t, 'title', e.currentTarget.value)} /></label>
				<div><span class="label">Due</span><DatePicker value={t.due_date ?? ''} today={data.today} onchange={(v) => save(t, 'due_date', v)} /></div>
				<div class="grid grid-cols-2 gap-3">
					<label
						><span class="label">Priority</span>
						<select class="field" value={t.priority ?? ''} onchange={(e) => save(t, 'priority', e.currentTarget.value)}>
							<option value="">None</option><option value="high">High</option><option value="medium">Medium</option><option value="low">Low</option>
						</select>
					</label>
					<label><span class="label">Project</span><input class="field" value={t.project ?? ''} onchange={(e) => save(t, 'project', e.currentTarget.value)} /></label>
				</div>
				<div class="grid grid-cols-2 gap-3">
					<label
						><span class="label">Repeat</span>
						<select class="field" value={t.repeat ?? ''} onchange={(e) => save(t, 'repeat', e.currentTarget.value)}>
							{#each REPEATS as r (r.id)}<option value={r.id}>{r.label}</option>{/each}
						</select>
					</label>
					<label
						><span class="label">Estimate</span>
						<select class="field" value={t.estimate_min ? String(t.estimate_min) : ''} onchange={(e) => save(t, 'estimate_min', e.currentTarget.value ? Number(e.currentTarget.value) : null)}>
							<option value="">None</option>
							{#if t.estimate_min && !ESTIMATES.includes(t.estimate_min)}<option value={String(t.estimate_min)}>{estimate(t.estimate_min)}</option>{/if}
							{#each ESTIMATES as m (m)}<option value={String(m)}>{estimate(m)}</option>{/each}
						</select>
					</label>
				</div>
				<div>
					<span class="label">Steps</span>
					{#if t.subtasks.length}
						<ul class="rows">
							{#each t.subtasks as s, i (i)}
								<li class="flex min-h-11 items-center gap-3">
									<Check square checked={s.done} label="{s.done ? 'Untick' : 'Tick'} {s.text}" onclick={() => setSubtasks(t, t.subtasks.map((x, j) => (j === i ? { ...x, done: !x.done } : x)))} />
									<span class="flex-1 text-sm leading-snug {s.done ? 'text-muted line-through' : ''}">{s.text}</span>
									<button
										type="button"
										class="-mr-2.5 flex h-11 w-11 items-center justify-center text-faint hover:text-muted"
										aria-label="Remove {s.text}"
										onclick={() => setSubtasks(t, t.subtasks.filter((_, j) => j !== i))}><Icon name="x" size={16} /></button
									>
								</li>
							{/each}
						</ul>
					{/if}
					<form
						class="mt-2 flex gap-2"
						onsubmit={(e) => {
							e.preventDefault();
							void addSub(t);
						}}
					>
						<input class="field flex-1" bind:value={newSub} placeholder="Add a step" aria-label="New step for {t.title}" />
						<button class="btn-ghost w-12 px-0" disabled={!newSub.trim()} aria-label="Add step"><Icon name="plus" /></button>
					</form>
				</div>
				{#if data.goals.length}
					<label
						><span class="label">Goal</span>
						<select class="field" value={t.goal_id ?? ''} onchange={(e) => save(t, 'goal_id', e.currentTarget.value)}>
							<option value="">None</option>
							{#each data.goals as g2 (g2.id)}<option value={g2.id}>{g2.title}</option>{/each}
						</select>
					</label>
				{/if}
				<div class="flex flex-wrap gap-2">
					{#if t.status !== 'done'}
						<button type="button" class="chip" aria-pressed={t.status === 'doing'} onclick={() => save(t, 'status', t.status === 'doing' ? 'todo' : 'doing')}>Doing now</button>
						<button type="button" class="chip" aria-pressed={!!t.hold} onclick={() => save(t, 'hold', t.hold ? 0 : 1)}>Hold me to this</button>
					{/if}
					{#if t.source_capture_id}<a class="chip" href="/inbox/{t.source_capture_id}">Where it came from</a>{/if}
					<button type="button" class="chip" onclick={() => act(api.remove('tasks', t.id))}>Delete</button>
				</div>
			</div>
		{/if}
	</li>
{/snippet}

<main class="page">
	<PageHeader title="Tasks" />
	<div class="flex flex-col gap-3">
		<Segmented label="Which tasks" options={FILTERS} value={data.filter} />
		<div class="flex items-center justify-between">
			<button type="button" class="btn-text" aria-pressed={byProject} onclick={() => (byProject = !byProject)}>{byProject ? 'Grouped by project' : 'Group by project'}</button>
			{#if data.filter !== 'done' && !adding}
				<button type="button" class="btn-text accent" onclick={() => (adding = true)}><Icon name="plus" size={18} />Add task</button>
			{/if}
		</div>
	</div>

	{#if adding}
		<form
			class="card flex flex-col gap-3"
			onsubmit={(e) => {
				e.preventDefault();
				void add();
			}}
		>
			<input class="field" bind:value={newTitle} placeholder="What needs doing?" aria-label="New task" />
			<DatePicker bind:value={newDue} today={data.today} />
			<div class="grid grid-cols-2 gap-3">
				<button type="button" class="btn-ghost" onclick={() => (adding = false)}>Cancel</button>
				<button class="btn" disabled={!newTitle.trim()}>Add</button>
			</div>
		</form>
	{/if}
	{#if error}<p class="text-sm text-accent" role="alert">{error}</p>{/if}

	{#if overdue.length}
		<Section title="From before">
			<ul class="rows">
				{#each overdue as t (t.id)}
					{@render taskRow(t, true)}
				{/each}
			</ul>
		</Section>
	{/if}

	{#if !main.length && !overdue.length}
		<EmptyState text={EMPTY[data.filter]} />
	{/if}

	{#each groups as g (g.name)}
		{#if g.tasks.length}
			<Section title={g.name || (overdue.length ? 'Today' : undefined)}>
				<ul class="rows">
					{#each g.tasks as t (t.id)}
						{@render taskRow(t, false)}
					{/each}
				</ul>
			</Section>
		{/if}
	{/each}

	{#if dropped}
		<p class="fixed inset-x-0 bottom-[calc(9rem+env(safe-area-inset-bottom))] z-30 mx-auto flex w-fit items-center gap-3 rounded-full bg-ink py-1 pr-2 pl-5 text-sm text-page shadow-lg md:bottom-24" role="status">
			Dropped
			<button type="button" class="h-9 rounded-full px-3 font-semibold" onclick={undoDrop}>Undo</button>
		</p>
	{:else if undo}
		<p class="fixed inset-x-0 bottom-[calc(9rem+env(safe-area-inset-bottom))] z-30 mx-auto flex w-fit items-center gap-3 rounded-full bg-ink py-1 pr-2 pl-5 text-sm text-page shadow-lg md:bottom-24" role="status">
			Saved
			<button type="button" class="h-9 rounded-full px-3 font-semibold" onclick={() => undo && act(api.patch('tasks', undo.id, { status: undo.status })).then(() => (undo = null))}>Undo</button>
		</p>
	{/if}
</main>
