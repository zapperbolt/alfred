<script lang="ts">
	import { monthLabel } from '$lib/dates';
	import EmptyState from '$lib/components/ui/EmptyState.svelte';
	import PageHeader from '$lib/components/ui/PageHeader.svelte';
	import Section from '$lib/components/ui/Section.svelte';
	let { data } = $props();

	const KIND: Record<string, string> = {
		goal_set: 'Set a goal',
		goal_done: 'Reached a goal',
		milestone: 'Milestone',
		trip: 'Trip',
		exam: 'Exam',
		event: 'Event',
		deadline: 'Deadline',
		person: 'Met',
		win: 'Win',
		memory: 'Memory',
		insight: 'Insight',
		decision: 'Decision',
		bucket: 'Bucket list',
		learning: 'Learned'
	};
	// Calendar items open on their own day.
	const link = (it: { href: string; date: string }) => (it.href === '/calendar' ? `/calendar?month=${it.date.slice(0, 7)}&day=${it.date}` : it.href);
	const day = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
</script>

<svelte:head><title>Timeline · Alfred</title></svelte:head>

<main class="page">
	<PageHeader title="Timeline" subtitle="Your life in order: goals, big days, people and what you learned." back={{ href: '/more', label: 'More' }} />

	{#each data.months as m (m.month)}
		<Section title={monthLabel(m.month)}>
			<ol class="ml-1.5 border-l border-line">
				{#each m.items as it, i (`${it.kind}-${it.href}-${it.date}-${i}`)}
					<li class="relative pl-5">
						<span class="absolute top-3.5 -left-[4.5px] h-2 w-2 rounded-full {it.kind === 'goal_done' || it.kind === 'win' ? 'bg-accent' : 'bg-faint'}" aria-hidden="true"></span>
						<a href={link(it)} class="flex min-h-11 flex-col justify-center py-2.5">
							<span class="text-xs text-muted">{KIND[it.kind] ?? 'Moment'} · {day(it.date)}</span>
							<span class="leading-snug break-words">{it.title}</span>
						</a>
					</li>
				{/each}
			</ol>
		</Section>
	{:else}
		<EmptyState text="As you set goals, write wins and keep memories, they gather here in order." />
	{/each}
</main>
