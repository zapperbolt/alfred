<script lang="ts">
	import { goto, invalidateAll } from '$app/navigation';
	import { api } from '$lib/client/api';
	let { data } = $props();
	let step = $state('');
	const g = $derived(data.goal);
	const save = async (body: Record<string, unknown>) => {
		await api.patch('goals', g.id, body);
		await invalidateAll();
	};
	const toggle = (i: number) => save({ milestones: g.milestones.map((m, j) => (j === i ? { ...m, done: !m.done } : m)) });
	const remove = (i: number) => save({ milestones: g.milestones.filter((_, j) => j !== i) });
	async function addStep() {
		if (!step.trim()) return;
		await save({ milestones: [...g.milestones, { text: step, done: false }] });
		step = '';
	}
</script>

<svelte:head><title>{g.title} · Alfred</title></svelte:head>

<main class="mx-auto max-w-xl space-y-8 px-5 pt-[max(2rem,env(safe-area-inset-top))]">
	<div>
		<a href="/goals" class="text-sm text-muted">‹ Goals</a>
		<h1 class="mt-2 text-3xl">{g.title}</h1>
		<span class="mt-3 block h-1.5 overflow-hidden rounded-full bg-well"><span class="block h-full rounded-full bg-accent" style="width: {Math.round(g.progress * 100)}%"></span></span>
	</div>

	<section>
		<h2 class="text-lg">Steps</h2>
		<ul class="mt-2 divide-y divide-line">
			{#each g.milestones as m, i (i)}
				<li class="flex items-center gap-3 py-2">
					<button type="button" class="h-6 min-h-0 w-6 rounded-md border {m.done ? 'border-accent bg-accent text-page' : 'border-faint'}" aria-pressed={m.done} aria-label="Step: {m.text}" onclick={() => toggle(i)}>{m.done ? '✓' : ''}</button>
					<span class="flex-1 {m.done ? 'text-muted line-through' : ''}">{m.text}</span>
					<button type="button" class="min-h-0 text-xs text-muted" aria-label="Remove step {m.text}" onclick={() => remove(i)}>Remove</button>
				</li>
			{/each}
		</ul>
		<form
			class="mt-3 flex gap-2"
			onsubmit={(e) => {
				e.preventDefault();
				void addStep();
			}}
		>
			<input class="field mt-0 flex-1" bind:value={step} placeholder="Add a step" aria-label="New step" />
			<button class="btn-ghost" disabled={!step.trim()}>Add</button>
		</form>
	</section>

	{#if g.tasks.length}
		<section>
			<h2 class="text-lg">Tasks</h2>
			<ul class="mt-2 space-y-1 text-sm">{#each g.tasks as t (t.id)}<li class={t.status === 'done' ? 'text-muted line-through' : ''}><a href="/tasks?open={t.id}&f={t.status === 'done' ? 'done' : 'today'}">{t.title}</a></li>{/each}</ul>
		</section>
	{/if}
	{#if g.habits.length}
		<section>
			<h2 class="text-lg">Habits</h2>
			<ul class="mt-2 space-y-1 text-sm">{#each g.habits as h (h.id)}<li><a href="/habits/{h.id}">{h.name}</a></li>{/each}</ul>
		</section>
	{/if}

	<section class="card grid gap-3 p-4 text-sm">
		<label
			>Status
			<select class="field" value={g.status} onchange={(e) => save({ status: e.currentTarget.value })}>
				<option value="active">Working on it</option><option value="paused">Paused</option><option value="done">Done</option><option value="dropped">Let go</option>
			</select>
		</label>
		<label>Target date <input class="field" type="date" value={g.target_date ?? ''} onchange={(e) => save({ target_date: e.currentTarget.value || null })} /></label>
		<div class="flex gap-2">
			<button type="button" class="btn-ghost" onclick={async () => (await api.remove('goals', g.id), goto('/goals'))}>Delete</button>
			{#if g.source_capture_id}<a class="btn-ghost" href="/inbox/{g.source_capture_id}">Where it came from</a>{/if}
		</div>
	</section>
</main>
