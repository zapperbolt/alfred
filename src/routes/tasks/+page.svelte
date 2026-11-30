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
	let dropped = $state<{ id: string; title: string; word: string } | null>(null);
	let dropTimer: ReturnType<typeof setTimeout> | undefined;
	let error = $state('');
	let adding = $state(false);
	let saving = $state(false);
	let newTitle = $state('');
	let newDue = $state('');
	let newSub = $state('');
	// Open the task named in the link once per link, not again after every save reloads the data.
	let appliedOpen: string | null = null;
	$effect(() => {
		if (data.open && data.open !== appliedOpen) openId = data.open;
		appliedOpen = data.open;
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

	/** Saves, shows a kind line if it did not, and always reloads so the screen matches what is stored. */
	async function act(p: Promise<unknown>): Promise<boolean> {
		error = '';
		let ok = true;
		try {
			await p;
		} catch (e) {
			ok = false;
			error = e instanceof ApiError && e.status < 500 ? e.message : "That didn't save. Try again in a moment.";
		}
		await invalidateAll();
		return ok;
	}
	async function toggle(t: Task) {
		const before = { id: t.id, status: t.status };
		if (await act(api.patch('tasks', t.id, { status: t.status === 'done' ? 'todo' : 'done' }))) {
			undo = before;
			setTimeout(() => (undo?.id === before.id && undo.status === before.status ? (undo = null) : null), 5000);
		}
	}
	async function undoToggle() {
		const u = undo;
		if (!u) return;
		undo = null;
		await act(api.patch('tasks', u.id, { status: u.status }));
	}
	const save = (t: Task, field: string, value: unknown) => act(api.patch('tasks', t.id, { [field]: value === '' ? null : value }));
	function saveTitle(t: Task, input: HTMLInputElement) {
		const title = input.value.trim();
		if (!title) {
			input.value = t.title;
			return;
		}
		if (title !== t.title) void save(t, 'title', title);
	}
	const setSubtasks = (t: Task, subtasks: Task['subtasks']) => act(api.patch('tasks', t.id, { subtasks }));
	async function addSub(t: Task) {
		const text = newSub.trim();
		if (!text) return;
		newSub = '';
		if (!(await setSubtasks(t, [...t.subtasks, { text, done: false }]))) newSub = text;
	}

	// Dropping (or deleting) waits a few seconds before deleting, so Undo simply cancels it.
	function commitDrop() {
		clearTimeout(dropTimer);
		const d = dropped;
		dropped = null;
		if (d) void act(api.remove('tasks', d.id));
	}
	function drop(t: Task, word = 'Dropped') {
		if (dropped) commitDrop();
		if (openId === t.id) openId = null;
		dropped = { id: t.id, title: t.title, word };
		dropTimer = setTimeout(commitDrop, 5000);
	}
	function undoDrop() {
		clearTimeout(dropTimer);
		dropped = null;
	}

	async function add() {
		const title = newTitle.trim();
		if (!title || saving) return;
		saving = true;
		const ok = await act(api.create('tasks', { title, due_date: newDue || null }));
		saving = false;
		if (!ok) return;
		newTitle = '';
		newDue = '';
		adding = false;
	}
</script>

<svelte:head><title>Tasks · Alfred</title></svelte:head>

{#snippet taskRow(t: Task, before: boolean)}
	<li>
		<div class="row">
			<Check checked={t.status === 'done'} label="{t.status === 'done' ? 'Reopen' : 'Complete'} {t.title}" onclick={() => toggle(t)} />
			<button type="button" class="flex min-h-11 min-w-0 flex-1 flex-col justify-center text-left" aria-expanded={openId === t.id} onclick={() => (openId = openId === t.id ? null : t.id)}>
				<span class="leading-snug break-words {t.status === 'done' ? 'text-muted line-through' : ''}">{t.title}</span>
				{#if meta(t)}<span class="text-xs text-muted">{meta(t)}</span>{/if}
				{#if t.hold && t.status !== 'done'}<span class="text-xs text-accent">Holding you to it</span>{/if}
				{#if t.postponed >= 3 && t.status !== 'done'}<span class="text-xs text-accent">Moved {t.postponed} times</span>{/if}
			</button>
			{#if t.priority === 'high'}<span class="h-2 w-2 shrink-0 rounded-full bg-accent" role="img" aria-label="High priority" title="High priority"></span>{/if}
			{#if t.due_date}<span class="shrink-0 text-xs text-muted">{shortDate(t.due_date)}</span>{/if}
		</div>
		{#if before && openId !== t.id}
			<div class="grid grid-cols-4 gap-1.5 pb-3 pl-9" role="group" aria-label="Move {t.title}">
				<button type="button" class="chip justify-center px-1 text-[0.8125rem]" onclick={() => save(t, 'due_date', q.today)}>Today</button>
				<button type="button" class="chip justify-center px-1 text-[0.8125rem]" onclick={() => save(t, 'due_date', q.tomorrow)}>Tomorrow</button>
				<button type="button" class="chip justify-center px-1 text-[0.8125rem]" onclick={() => save(t, 'due_date', null)}>Someday</button>
				<button type="button" class="chip justify-center px-1 text-[0.8125rem]" onclick={() => drop(t)}>Drop</button>
			</div>
		{/if}
		{#if openId === t.id}
			<div class="flex flex-col gap-4 pb-4 pl-9">
				<label><span class="label">Title</span><input class="field" value={t.title} onchange={(e) => saveTitle(t, e.currentTarget)} /></label>
				<div><span class="label">Due</span><DatePicker value={t.due_date ?? ''} today={data.today} onchange={(v) => save(t, 'due_date', v)} /></div>
				<div class="grid grid-cols-2 gap-3">
					<label
						><span class="label">Priority</span>
						<select class="field" value={t.priority ?? ''} onchange={(e) => save(t, 'priority', e.currentTarget.value)}>
							<option value="">None</option><option value="high">High</option><option value="medium">Medium</option><option value="low">Low</option>
						</select>
					</label>
					<label><span class="label">Project</span><input class="field" value={t.project ?? ''} onchange={(e) => save(t, 'project', e.currentTarget.value.trim())} /></label>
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
									<span class="min-w-0 flex-1 text-sm leading-snug break-words {s.done ? 'text-muted line-through' : ''}">{s.text}</span>
									<button
										type="button"
										class="-mr-2.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-faint hover:bg-well hover:text-ink"
										aria-label="Remove {s.text}"
										onclick={() => setSubtasks(t, t.subtasks.filter((_, j) => j !== i))}><Icon name="x" size={18} /></button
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
						<input class="field min-w-0 flex-1" bind:value={newSub} placeholder="Add a step" aria-label="New step for {t.title}" />
						<button class="btn-ghost w-12 shrink-0 px-0" disabled={!newSub.trim()} aria-label="Add step"><Icon name="plus" /></button>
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
					<button type="button" class="chip" onclick={() => drop(t, 'Deleted')}>Delete</button>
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
			<button type="button" class="btn-text -ml-1 {byProject ? 'accent' : ''}" aria-pressed={byProject} onclick={() => (byProject = !byProject)}>Group by project</button>
			{#if data.filter !== 'done' && !adding}
				<button type="button" class="btn-text accent -mr-1 gap-1" onclick={() => (adding = true)}><Icon name="plus" size={18} />Add task</button>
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
				<button class="btn" disabled={!newTitle.trim() || saving}>Add</button>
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
		<p class="toast" role="status">{dropped.word}<button type="button" onclick={undoDrop}>Undo</button></p>
	{:else if undo}
		<p class="toast" role="status">{undo.status === 'done' ? 'Reopened' : 'Done'}<button type="button" onclick={undoToggle}>Undo</button></p>
	{/if}
</main>
