<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { api, ApiError } from '$lib/client/api';
	import { shortDate } from '$lib/dates';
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

	let byProject = $state(false);
	let openId = $state<string | null>(null);
	let undo = $state<{ id: string; status: string } | null>(null);
	let error = $state('');
	let adding = $state(false);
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
		undo = { id: t.id, status: t.status };
		setTimeout(() => (undo?.id === t.id ? (undo = null) : null), 5000);
		return act(api.patch('tasks', t.id, { status: t.status === 'done' ? 'todo' : 'done' }));
	}
	const save = (t: Task, field: string, value: unknown) => act(api.patch('tasks', t.id, { [field]: value === '' ? null : value }));
	async function add() {
		if (!newTitle.trim()) return;
		await act(api.create('tasks', { title: newTitle, due_date: newDue || null }));
		newTitle = '';
		newDue = '';
		adding = false;
	}
</script>

<svelte:head><title>Tasks · Alfred</title></svelte:head>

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

	{#if !data.tasks.length}
		<EmptyState text={EMPTY[data.filter]} />
	{/if}

	{#each groups as g (g.name)}
		{#if g.tasks.length}
			<Section title={g.name || undefined}>
				<ul class="rows">
					{#each g.tasks as t (t.id)}
						<li class="py-1">
							<div class="row">
								<Check checked={t.status === 'done'} label="{t.status === 'done' ? 'Reopen' : 'Complete'} {t.title}" onclick={() => toggle(t)} />
								<button type="button" class="flex min-h-11 flex-1 flex-col justify-center text-left" onclick={() => (openId = openId === t.id ? null : t.id)}>
									<span class="leading-snug {t.status === 'done' ? 'text-muted line-through' : ''}">{t.title}</span>
									{#if t.hold && t.status !== 'done'}<span class="text-xs text-accent">Holding you to it</span>{/if}
								</button>
								{#if t.priority === 'high'}<span class="h-2 w-2 rounded-full bg-accent" title="High priority"></span>{/if}
								{#if t.due_date}<span class="text-xs text-muted">{shortDate(t.due_date)}</span>{/if}
							</div>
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
					{/each}
				</ul>
			</Section>
		{/if}
	{/each}

	{#if undo}
		<p class="fixed inset-x-0 bottom-[calc(9rem+env(safe-area-inset-bottom))] z-30 mx-auto flex w-fit items-center gap-3 rounded-full bg-ink py-1 pr-2 pl-5 text-sm text-page shadow-lg md:bottom-24" role="status">
			Saved
			<button type="button" class="h-9 rounded-full px-3 font-semibold" onclick={() => undo && act(api.patch('tasks', undo.id, { status: undo.status })).then(() => (undo = null))}>Undo</button>
		</p>
	{/if}
</main>
