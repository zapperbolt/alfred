<script lang="ts">
	import { goto, invalidateAll } from '$app/navigation';
	import { api } from '$lib/client/api';
	import { heatGrid } from '$lib/heatgrid';
	import PageHeader from '$lib/components/ui/PageHeader.svelte';
	import Section from '$lib/components/ui/Section.svelte';

	let { data } = $props();
	const grid = $derived(heatGrid(data.logDates, data.today, 12));
	const save = async (field: string, value: unknown) => {
		await api.patch('habits', data.habit.id, { [field]: value });
		await invalidateAll();
	};
	const DAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
</script>

<svelte:head><title>{data.habit.name} · Alfred</title></svelte:head>

<main class="page">
	<PageHeader title={data.habit.name} subtitle={data.weeksOnTarget ? `${data.weeksOnTarget} weeks on target` : 'A fresh week'} back={{ href: '/habits', label: 'Habits' }} />

	<Section title="Last 12 weeks" card>
		<div class="flex gap-2">
			<div class="grid grid-rows-7 gap-1 text-[0.625rem] leading-none text-muted">
				{#each DAYS as d, i (i)}<span class="flex h-4 items-center">{d}</span>{/each}
			</div>
			<div class="grid flex-1 grid-cols-12 gap-1">
				{#each grid as week, w (w)}
					<div class="grid grid-rows-7 gap-1">
						{#each week as c (c.date)}
							<span class="block aspect-square w-full max-w-4 rounded-[3px] {c.future ? 'bg-transparent' : c.done ? 'bg-accent' : 'bg-well'}" title={c.date}></span>
						{/each}
					</div>
				{/each}
			</div>
		</div>
	</Section>

	<Section title="Settings" card>
		<label><span class="label">Name</span><input class="field" value={data.habit.name} onchange={(e) => save('name', e.currentTarget.value)} /></label>
		<div>
			<span class="label">Times a week</span>
			<div class="grid grid-cols-7 gap-1.5">
				{#each [1, 2, 3, 4, 5, 6, 7] as n (n)}
					<button type="button" class="chip h-11 justify-center px-0" aria-pressed={data.habit.target_per_week === n} onclick={() => save('target_per_week', n)}>{n}</button>
				{/each}
			</div>
		</div>
		<label><span class="label">2-minute version</span><input class="field" value={data.habit.minimum ?? ''} placeholder="e.g. one page" onchange={(e) => save('minimum', e.currentTarget.value || null)} /></label>
		{#if data.goals.length}
			<label
				><span class="label">Goal</span>
				<select class="field" value={data.habit.goal_id ?? ''} onchange={(e) => save('goal_id', e.currentTarget.value || null)}>
					<option value="">None</option>
					{#each data.goals as g (g.id)}<option value={g.id}>{g.title}</option>{/each}
				</select>
			</label>
		{/if}
		<div class="flex flex-wrap gap-2">
			<button type="button" class="chip" onclick={() => save('active', data.habit.active ? 0 : 1)}>{data.habit.active ? 'Rest this habit' : 'Bring it back'}</button>
			{#if data.habit.source_capture_id}<a class="chip" href="/inbox/{data.habit.source_capture_id}">Where it came from</a>{/if}
			<button type="button" class="chip" onclick={async () => (await api.remove('habits', data.habit.id), goto('/habits'))}>Delete</button>
		</div>
	</Section>

	{#if data.notes.length}
		<Section title="Notes">
			<ul class="rows">{#each data.notes as n (n.date)}<li class="row items-start text-sm"><span class="w-20 shrink-0 text-muted">{n.date}</span><span>{n.note}</span></li>{/each}</ul>
		</Section>
	{/if}
</main>
