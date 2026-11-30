<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { api, ApiError } from '$lib/client/api';

	let { data } = $props();
	const FILTERS = [
		{ id: 'today', label: 'Today' },
		{ id: 'upcoming', label: 'Upcoming' },
		{ id: 'anytime', label: 'Anytime' },
		{ id: 'done', label: 'Done' }
	];

	let byProject = $state(false);
	let openId = $state<string | null>(null);
	let undo = $state<{ id: string; status: string } | null>(null);
	let error = $state('');
	let newTitle = $state('');
	let newDue = $state('');
	$effect(() => {
		if (data.open) openId = data.open;
	});

	type Task = (typeof data.tasks)[number];
	const groups = $derived.by(() => {
		if (!byProject) return [{ name: '', tasks: data.tasks }];
		const m = new Map<string, Task[]>();
		for (const t of data.tasks) m.set(t.project ?? 'No project', [...(m.get(t.project ?? 'No project') ?? []), t]);
		return [...m].map(([name, tasks]) => ({ name, tasks }));
	});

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
		const status = t.status === 'done' ? 'todo' : 'done';
		undo = { id: t.id, status: t.status };
		setTimeout(() => (undo?.id === t.id ? (undo = null) : null), 5000);
		return act(api.patch('tasks', t.id, { status }));
	}
	function save(t: Task, field: string, value: unknown) {
		return act(api.patch('tasks', t.id, { [field]: value === '' ? null : value }));
	}
	async function add() {
		if (!newTitle.trim()) return;
		await act(api.create('tasks', { title: newTitle, due_date: newDue || null }));
		newTitle = '';
		newDue = '';
	}
	const when = (d: string | null) => (d ? new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }) : '');
</script>

<svelte:head><title>Tasks · Alfred</title></svelte:head>

<main class="mx-auto max-w-xl px-5 pt-[max(2rem,env(safe-area-inset-top))]">
	<h1 class="text-3xl">Tasks</h1>
	<nav class="mt-4 flex gap-1 overflow-x-auto" aria-label="Which tasks">
		{#each FILTERS as f (f.id)}
			<a href="?f={f.id}" class="rounded-full px-3 py-2 text-sm whitespace-nowrap {data.filter === f.id ? 'bg-ink text-page' : 'bg-well'}" aria-current={data.filter === f.id ? 'page' : undefined}>{f.label}</a>
		{/each}
		<label class="ml-auto flex items-center gap-2 px-2 text-xs text-muted"><input type="checkbox" class="min-h-0" bind:checked={byProject} />By project</label>
	</nav>

	{#if data.filter !== 'done'}
		<form
			class="mt-5 flex gap-2"
			onsubmit={(e) => {
				e.preventDefault();
				void add();
			}}
		>
			<input class="field mt-0 flex-1" bind:value={newTitle} placeholder="Add a task" aria-label="New task" />
			<input class="field mt-0 w-36" type="date" bind:value={newDue} aria-label="Due date" />
			<button class="btn-ghost" disabled={!newTitle.trim()}>Add</button>
		</form>
	{/if}
	{#if error}<p class="mt-2 text-sm text-accent" role="alert">{error}</p>{/if}

	{#each groups as g (g.name)}
		{#if g.name}<h2 class="mt-6 text-sm font-semibold text-muted">{g.name}</h2>{/if}
		<ul class="mt-2 divide-y divide-line">
			{#each g.tasks as t (t.id)}
				<li class="py-2">
					<div class="flex items-center gap-3">
						<button
							type="button"
							class="h-6 min-h-0 w-6 shrink-0 rounded-full border {t.status === 'done' ? 'border-accent bg-accent text-page' : t.status === 'doing' ? 'border-accent' : 'border-faint'}"
							aria-label="{t.status === 'done' ? 'Reopen' : 'Complete'} {t.title}"
							onclick={() => toggle(t)}>{t.status === 'done' ? '✓' : ''}</button
						>
						<button type="button" class="min-h-0 flex-1 py-1 text-left {t.status === 'done' ? 'text-muted line-through' : ''}" onclick={() => (openId = openId === t.id ? null : t.id)}>
							{t.title}
							{#if t.hold && t.status !== 'done'}<span class="text-xs text-accent"> · holding you to it</span>{/if}
						</button>
						<span class="text-xs text-muted">{t.priority === 'high' ? 'High · ' : ''}{when(t.due_date)}</span>
					</div>
					{#if openId === t.id}
						<div class="mt-3 grid gap-3 pl-9 text-sm">
							<label>Title <input class="field" value={t.title} onchange={(e) => save(t, 'title', e.currentTarget.value)} /></label>
							<div class="grid grid-cols-2 gap-3">
								<label>Due <input class="field" type="date" value={t.due_date ?? ''} onchange={(e) => save(t, 'due_date', e.currentTarget.value)} /></label>
								<label
									>Priority
									<select class="field" value={t.priority ?? ''} onchange={(e) => save(t, 'priority', e.currentTarget.value)}>
										<option value="">None</option><option value="high">High</option><option value="medium">Medium</option><option value="low">Low</option>
									</select>
								</label>
								<label>Project <input class="field" value={t.project ?? ''} onchange={(e) => save(t, 'project', e.currentTarget.value)} /></label>
								<label
									>Goal
									<select class="field" value={t.goal_id ?? ''} onchange={(e) => save(t, 'goal_id', e.currentTarget.value)}>
										<option value="">None</option>
										{#each data.goals as g (g.id)}<option value={g.id}>{g.title}</option>{/each}
									</select>
								</label>
							</div>
							<div class="flex flex-wrap gap-2">
								{#if t.status !== 'done'}
									<button type="button" class="btn-ghost" onclick={() => save(t, 'status', t.status === 'doing' ? 'todo' : 'doing')}>{t.status === 'doing' ? 'Not doing now' : 'Doing now'}</button>
									<button type="button" class="btn-ghost" onclick={() => save(t, 'hold', t.hold ? 0 : 1)}>{t.hold ? 'Stop holding me to it' : 'Hold me to this'}</button>
								{/if}
								<button type="button" class="btn-ghost" onclick={() => act(api.remove('tasks', t.id))}>Delete</button>
								{#if t.source_capture_id}<a class="btn-ghost" href="/inbox/{t.source_capture_id}">Where it came from</a>{/if}
							</div>
						</div>
					{/if}
				</li>
			{:else}
				<li class="py-8 text-center text-sm text-muted">Nothing here.</li>
			{/each}
		</ul>
	{/each}
	{#if undo}
		<p class="fixed inset-x-0 bottom-[calc(6rem+env(safe-area-inset-bottom))] mx-auto w-fit rounded-full bg-ink px-4 py-2 text-sm text-page" role="status">
			Saved. <button type="button" class="min-h-0 font-semibold" onclick={() => undo && act(api.patch('tasks', undo.id, { status: undo.status })).then(() => (undo = null))}>Undo</button>
		</p>
	{/if}
</main>
