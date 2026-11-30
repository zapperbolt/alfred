<script lang="ts">
	import { goto, invalidateAll } from '$app/navigation';
	import { api } from '$lib/client/api';
	import Check from '$lib/components/ui/Check.svelte';
	import DatePicker from '$lib/components/ui/DatePicker.svelte';
	import Icon from '$lib/components/ui/Icon.svelte';
	import PageHeader from '$lib/components/ui/PageHeader.svelte';
	import Section from '$lib/components/ui/Section.svelte';
	import Segmented from '$lib/components/ui/Segmented.svelte';

	let { data } = $props();
	let step = $state('');
	const g = $derived(data.goal);
	const today = new Date().toISOString().slice(0, 10);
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

<main class="page">
	<div class="flex flex-col gap-4">
		<PageHeader title={g.title} back={{ href: '/goals', label: 'Goals' }} />
		<div class="flex items-center gap-3">
			<span class="block h-1.5 flex-1 overflow-hidden rounded-full bg-well"><span class="block h-full rounded-full bg-accent" style="width: {Math.round(g.progress * 100)}%"></span></span>
			<span class="text-sm text-muted tabular-nums">{Math.round(g.progress * 100)}%</span>
		</div>
	</div>

	<Section title="Steps">
		{#if g.milestones.length}
			<ul class="rows">
				{#each g.milestones as m, i (i)}
					<li class="row">
						<Check square checked={m.done} label="Step: {m.text}" onclick={() => toggle(i)} />
						<span class="flex-1 leading-snug {m.done ? 'text-muted line-through' : ''}">{m.text}</span>
						<button type="button" class="flex h-11 w-11 items-center justify-center rounded-full text-faint hover:bg-well hover:text-ink" aria-label="Remove step {m.text}" onclick={() => remove(i)}><Icon name="x" size={18} /></button>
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
			<input class="field flex-1" bind:value={step} placeholder="Add a step" aria-label="New step" />
			<button class="btn-ghost w-12 px-0" disabled={!step.trim()} aria-label="Add step"><Icon name="plus" /></button>
		</form>
	</Section>

	{#if g.tasks.length}
		<Section title="Tasks">
			<ul class="rows">{#each g.tasks as t (t.id)}<li><a href="/tasks?open={t.id}&f={t.status === 'done' ? 'done' : 'today'}" class="row {t.status === 'done' ? 'text-muted line-through' : ''}">{t.title}</a></li>{/each}</ul>
		</Section>
	{/if}
	{#if g.habits.length}
		<Section title="Habits">
			<ul class="rows">{#each g.habits as h (h.id)}<li><a href="/habits/{h.id}" class="row">{h.name}</a></li>{/each}</ul>
		</Section>
	{/if}

	<Section title="About this goal" card>
		<Segmented
			label="Status"
			value={g.status}
			onselect={(s) => save({ status: s })}
			options={[
				{ id: 'active', label: 'Active' },
				{ id: 'paused', label: 'Paused' },
				{ id: 'done', label: 'Done' },
				{ id: 'dropped', label: 'Let go' }
			]}
		/>
		<div><span class="label">Target date</span><DatePicker value={g.target_date ?? ''} {today} onchange={(v) => save({ target_date: v || null })} /></div>
		<div class="flex flex-wrap gap-2">
			{#if g.source_capture_id}<a class="chip" href="/inbox/{g.source_capture_id}">Where it came from</a>{/if}
			<button type="button" class="chip" onclick={async () => (await api.remove('goals', g.id), goto('/goals'))}>Delete</button>
		</div>
	</Section>
</main>
