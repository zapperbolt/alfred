<script lang="ts">
	import { withUnit } from '../habits/words';
	import { monthLabel } from '$lib/dates';
	import EmptyState from '$lib/components/ui/EmptyState.svelte';
	import PageHeader from '$lib/components/ui/PageHeader.svelte';
	import Segmented from '$lib/components/ui/Segmented.svelte';
	let { data } = $props();

	let kind = $state<'week' | 'month'>('week');
	const shown = $derived(data.reviews.filter((r) => r.kind === kind));
	type Review = (typeof data.reviews)[number];

	const dayMonth = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
	const heading = (r: Review) => (r.kind === 'week' ? `Week of ${dayMonth(r.start_date)}` : monthLabel(r.period.slice(0, 7)));
	const num = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1).replace(/\.0$/, ''));

	function numbers(r: Review): { label: string; value: string }[] {
		const s = r.stats;
		const out = [
			{ label: 'Tasks done', value: String(s.tasksDone) },
			{ label: 'Days written', value: `${s.journalDays} of ${s.days}` }
		];
		if (s.moodAvg != null) out.push({ label: 'Mood', value: `${num(s.moodAvg)} out of 5` });
		if (s.priorities?.picked) out.push({ label: 'Three things hit', value: `${s.priorities.hit} of ${s.priorities.picked}` });
		return out;
	}
</script>

<svelte:head><title>Reviews · Alfred</title></svelte:head>

<main class="page">
	<PageHeader title="Reviews" subtitle="A look back at each week and month, counted from what you did." back={{ href: '/more', label: 'More' }} />
	<Segmented
		label="Which reviews"
		options={[
			{ id: 'week', label: 'Weeks' },
			{ id: 'month', label: 'Months' }
		]}
		value={kind}
		onselect={(id) => (kind = id as 'week' | 'month')}
	/>

	{#each shown as r (r.period)}
		<article class="card flex flex-col gap-4">
			<h2>{heading(r)}</h2>
			{#if r.paragraph}<p class="prose-page">{r.paragraph}</p>{/if}

			<dl class="grid grid-cols-2 gap-4">
				{#each numbers(r) as n (n.label)}
					<div>
						<dt class="text-xs text-muted">{n.label}</dt>
						<dd class="mt-0.5 font-medium">{n.value}</dd>
					</div>
				{/each}
			</dl>

			{#if r.stats.habits.length}
				<div>
					<h3 class="eyebrow mb-1">Habits</h3>
					<ul class="rows">
						{#each r.stats.habits as h, i (i)}
							<li class="flex min-h-11 items-center justify-between gap-3 py-2 text-sm">
								<span class="min-w-0 break-words">{h.name}</span><span class="shrink-0 text-muted tabular-nums">{h.done}/{h.expected}</span>
							</li>
						{/each}
					</ul>
				</div>
			{/if}

			{#if r.stats.goals.length}
				<div>
					<h3 class="eyebrow mb-1">Goals</h3>
					<ul class="rows">
						{#each r.stats.goals as g, i (i)}
							<li class="flex min-h-11 items-center justify-between gap-3 py-2 text-sm">
								<span class="min-w-0 break-words">{g.title}</span><span class="shrink-0 text-muted tabular-nums">{withUnit(g.from, g.unit)} → {withUnit(g.to, g.unit)}</span>
							</li>
						{/each}
					</ul>
				</div>
			{/if}

			{#if r.stats.milestones.length}
				<div>
					<h3 class="eyebrow mb-1">Milestones</h3>
					<ul class="rows">
						{#each r.stats.milestones as m, i (i)}
							<li class="flex min-h-11 items-center py-2 text-sm">{m}</li>
						{/each}
					</ul>
				</div>
			{/if}
		</article>
	{:else}
		<EmptyState text={kind === 'week' ? 'Your first weekly review arrives on Monday morning.' : 'Your first monthly review arrives on the 1st.'} />
	{/each}
</main>
