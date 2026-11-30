<script lang="ts">
	import EmptyState from '$lib/components/ui/EmptyState.svelte';
	import PageHeader from '$lib/components/ui/PageHeader.svelte';
	import Section from '$lib/components/ui/Section.svelte';
	let { data } = $props();

	const p = $derived(data.patterns);
	const num = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1).replace(/\.0$/, ''));
	const empty = $derived(!p.mood.length && !p.measured.length && !p.together.length && !p.themes.length);
	const days = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`;
</script>

<svelte:head><title>Patterns · Alfred</title></svelte:head>

<main class="page">
	<PageHeader
		title="Patterns"
		subtitle="Worked out from your own entries and ticks. They need a couple of weeks of data, and mood comes from the evening check-in."
		back={{ href: '/more', label: 'More' }}
	/>

	{#if empty}
		<EmptyState
			text={p.moodDays
				? `Nothing stands out yet. You have mood for ${days(p.moodDays)} so far; patterns show up after a couple of weeks of check-ins.`
				: 'Nothing yet. Do the evening check-in for a couple of weeks and patterns will show up here.'}
		/>
	{:else}
		{#if p.mood.length}
			<Section title="Habits and mood">
				<ul class="rows">
					{#each p.mood as m (m.habit)}
						<li class="py-3 leading-relaxed">On days with {m.habit} you felt {num(m.withMood)} out of 5; on days without, {num(m.withoutMood)}.</li>
					{/each}
				</ul>
			</Section>
		{/if}

		{#if p.measured.length}
			<Section title="Numbers and mood">
				<ul class="rows">
					{#each p.measured as m (m.habit)}
						<li class="py-3 leading-relaxed">On days with {num(m.threshold)}+ {m.unit} of {m.habit} you felt {num(m.aboveMood)} out of 5; with less, {num(m.belowMood)}.</li>
					{/each}
				</ul>
			</Section>
		{/if}

		{#if p.together.length}
			<Section title="What goes together">
				<ul class="rows">
					{#each p.together as t (`${t.a}|${t.b}`)}
						<li class="py-3 leading-relaxed">{t.b} happens on {t.withA}% of days with {t.a}, and {t.withoutA}% of days without.</li>
					{/each}
				</ul>
			</Section>
		{/if}

		{#if p.themes.length}
			<Section title="What keeps coming up">
				<ul class="rows">
					{#each p.themes as t (t.tag)}
						<li class="py-3 leading-relaxed">
							“{t.tag}” came up in {t.count} entries this past month{t.struggles ? `, ${t.struggles} of them hard days` : ''}.
						</li>
					{/each}
				</ul>
			</Section>
		{/if}

		<p class="text-xs text-muted">Based on {days(p.moodDays)} with a mood over the last three months.</p>
	{/if}
</main>
