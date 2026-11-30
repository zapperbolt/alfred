<script lang="ts">
	import { goto, invalidateAll } from '$app/navigation';
	import { api } from '$lib/client/api';
	import { heatGrid } from '$lib/heatgrid';

	let { data } = $props();
	const grid = $derived(heatGrid(data.logDates, data.today, 12));
	const save = async (field: string, value: unknown) => {
		await api.patch('habits', data.habit.id, { [field]: value });
		await invalidateAll();
	};
</script>

<svelte:head><title>{data.habit.name} · Alfred</title></svelte:head>

<main class="mx-auto max-w-xl space-y-8 px-5 pt-[max(2rem,env(safe-area-inset-top))]">
	<div>
		<a href="/habits" class="text-sm text-muted">‹ Habits</a>
		<h1 class="mt-2 text-3xl">{data.habit.name}</h1>
		<p class="mt-1 text-sm text-muted">{data.weeksOnTarget ? `${data.weeksOnTarget} weeks on target` : 'A fresh week'}</p>
	</div>

	<section aria-label="Last 12 weeks">
		<div class="flex gap-1">
			{#each grid as week, w (w)}
				<div class="flex flex-col gap-1">
					{#each week as c (c.date)}
						<span class="block h-4 w-4 rounded-[4px] {c.future ? 'bg-transparent' : c.done ? 'bg-accent' : 'bg-well'}" title={c.date}></span>
					{/each}
				</div>
			{/each}
		</div>
		<p class="mt-2 text-xs text-muted">Each column is a week, Monday at the top.</p>
	</section>

	<section class="card grid gap-3 p-4 text-sm">
		<label>Name <input class="field" value={data.habit.name} onchange={(e) => save('name', e.currentTarget.value)} /></label>
		<label
			>Times a week
			<select class="field" value={data.habit.target_per_week} onchange={(e) => save('target_per_week', Number(e.currentTarget.value))}>
				{#each [1, 2, 3, 4, 5, 6, 7] as n (n)}<option value={n}>{n === 7 ? 'Every day' : n}</option>{/each}
			</select>
		</label>
		<label>2-minute version <input class="field" value={data.habit.minimum ?? ''} placeholder="e.g. one page" onchange={(e) => save('minimum', e.currentTarget.value || null)} /></label>
		<label
			>Goal
			<select class="field" value={data.habit.goal_id ?? ''} onchange={(e) => save('goal_id', e.currentTarget.value || null)}>
				<option value="">None</option>
				{#each data.goals as g (g.id)}<option value={g.id}>{g.title}</option>{/each}
			</select>
		</label>
		<div class="flex flex-wrap gap-2">
			<button type="button" class="btn-ghost" onclick={() => save('active', data.habit.active ? 0 : 1)}>{data.habit.active ? 'Rest this habit' : 'Bring it back'}</button>
			<button type="button" class="btn-ghost" onclick={async () => (await api.remove('habits', data.habit.id), goto('/habits'))}>Delete</button>
			{#if data.habit.source_capture_id}<a class="btn-ghost" href="/inbox/{data.habit.source_capture_id}">Where it came from</a>{/if}
		</div>
	</section>

	{#if data.notes.length}
		<section>
			<h2 class="text-lg">Notes</h2>
			<ul class="mt-2 space-y-2 text-sm">{#each data.notes as n (n.date)}<li><span class="text-muted">{n.date}</span> {n.note}</li>{/each}</ul>
		</section>
	{/if}
</main>
