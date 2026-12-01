<script lang="ts">
	// Progress: what showing up is adding up to. All of it worked out by code from
	// your own ticks and entries, no AI. Numbers only ever count up or compare
	// weeks; nothing here resets on a missed day.
	import Icon, { type IconName } from '$lib/components/ui/Icon.svelte';
	import PageHeader from '$lib/components/ui/PageHeader.svelte';
	import Section from '$lib/components/ui/Section.svelte';

	let { data } = $props();
	const m = $derived(data.momentum);
	const p = $derived(data.patterns);
	const LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
	const WEEK_NAMES = ['3 weeks ago', '2 weeks ago', 'Last week', 'This week'];
	const days = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`;
	const num = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1).replace(/\.0$/, ''));
	const thisWeekShown = $derived(m.week.filter((d) => d.shown).length);

	const trend = $derived.by(() => {
		const { thisWeek, lastWeek } = m.habits;
		if (thisWeek === null) return null;
		if (lastWeek === null) return `${thisWeek}% of your habits done so far this week.`;
		const diff = thisWeek - lastWeek;
		if (Math.abs(diff) < 5) return `${thisWeek}% this week, about the same as last week.`;
		return diff > 0 ? `${thisWeek}% this week, up from ${lastWeek}% last week.` : `${thisWeek}% this week, ${lastWeek}% last week. There's still time.`;
	});
	const learned = $derived(p.mood.length + p.measured.length + p.together.length + p.themes.length);
	const LOOK: { href: string; label: string; hint: string; icon: IconName }[] = [
		{ href: '/reviews', label: 'Week and month reviews', hint: 'Your weeks, looked back on', icon: 'book' },
		{ href: '/timeline', label: 'Timeline', hint: 'Your life in order', icon: 'timeline' },
		{ href: '/ask', label: 'Ask your journal', hint: 'Search or ask about your own words', icon: 'keyboard' }
	];
</script>

<svelte:head><title>Progress · Alfred</title></svelte:head>

<main class="page">
	<PageHeader title="Progress" subtitle="What showing up is adding up to." />

	<section class="card flex flex-col gap-4">
		<div class="flex items-end justify-between gap-4">
			<div class="flex flex-col">
				<span class="serif text-5xl leading-none tabular-nums">{m.shownUp}</span>
				<span class="mt-1 text-sm text-muted">{m.shownUp === 1 ? 'day' : 'days'} shown up, all time</span>
			</div>
			<span class="text-right text-sm text-muted">{thisWeekShown} of {m.week.filter((d) => !d.future).length}<br />this week</span>
		</div>
		<div class="grid grid-cols-7 gap-1" role="img" aria-label="This week: shown up {thisWeekShown} days">
			{#each m.week as d, i (d.date)}
				<span class="flex flex-col items-center gap-1.5">
					<span class="h-8 w-full max-w-10 rounded-lg {d.shown ? 'bg-accent' : d.today ? 'border-[1.5px] border-accent' : d.future ? 'border border-dashed border-line' : 'bg-well'}"></span>
					<span class="text-xs {d.today ? 'font-semibold text-ink' : 'text-faint'}">{LETTERS[i]}</span>
				</span>
			{/each}
		</div>
		<p class="text-sm text-muted">A day counts when you tick a habit, finish a task or write. It never gets taken away.</p>
	</section>

	{#if data.habits.length}
		<Section title="Habits">
			{#if trend}<p class="leading-snug">{trend}</p>{/if}
			<div class="grid grid-cols-4 items-end gap-3" role="img" aria-label="Habits done each of the last four weeks">
				{#each m.habits.weeks as w, i (w.start)}
					<span class="flex flex-col items-center gap-1.5">
						<span class="text-xs text-muted tabular-nums">{w.pct === null ? '–' : `${w.pct}%`}</span>
						<span class="flex h-24 w-full items-end overflow-hidden rounded-lg bg-well">
							<span class="w-full rounded-lg {i === 3 ? 'bg-accent' : 'bg-faint/60'}" style="height: {w.pct ?? 0}%"></span>
						</span>
						<span class="text-center text-[0.6875rem] leading-tight {i === 3 ? 'font-semibold text-ink' : 'text-muted'}">{WEEK_NAMES[i]}</span>
					</span>
				{/each}
			</div>
			<ul class="rows">
				{#each data.habits as h (h.id)}
					<li>
						<a href="/habits/{h.id}" class="row">
							<span class="min-w-0 flex-1 truncate">{h.name}</span>
							<span class="h-1.5 w-20 shrink-0 overflow-hidden rounded-full bg-well">
								<span class="block h-full rounded-full bg-accent" style="width: {h.consistency ?? 0}%"></span>
							</span>
							<span class="w-14 shrink-0 text-right text-sm text-muted tabular-nums">{h.consistency === null ? 'New' : `${h.consistency}%`}</span>
						</a>
					</li>
				{/each}
			</ul>
			<p class="text-xs text-muted">Each habit's share of the last four weeks. "New" until there are three days to go on.</p>
		</Section>
	{/if}

	{#if m.promises.answered}
		<Section title="Kept your word">
			<p class="leading-snug">
				Of the last {days(m.promises.answered)} you set one thing for, you did it on {m.promises.kept}{m.promises.partly ? ` and partly on ${m.promises.partly}` : ''}.
			</p>
		</Section>
	{/if}

	<Section title="What your journal shows">
		{#if learned}
			<ul class="rows">
				{#each p.mood as x (x.habit)}
					<li class="py-3 leading-relaxed">On days with {x.habit} you felt {num(x.withMood)} out of 5; on days without, {num(x.withoutMood)}.</li>
				{/each}
				{#each p.measured as x (x.habit)}
					<li class="py-3 leading-relaxed">With {num(x.threshold)}+ {x.unit} of {x.habit} you felt {num(x.aboveMood)} out of 5; with less, {num(x.belowMood)}.</li>
				{/each}
				{#each p.together as t (`${t.a}|${t.b}`)}
					<li class="py-3 leading-relaxed">{t.b} happens on {t.withA}% of days with {t.a}, and {t.withoutA}% of days without.</li>
				{/each}
				{#each p.themes as t (t.tag)}
					<li class="py-3 leading-relaxed">“{t.tag}” came up in {t.count} entries this month{t.struggles ? `, ${t.struggles} of them hard days` : ''}.</li>
				{/each}
			</ul>
		{:else}
			<div class="flex flex-col gap-2 rounded-card bg-well px-4 py-4">
				<p class="leading-snug">
					{p.moodDays ? `${days(p.moodDays)} of check-ins so far.` : 'Nothing yet.'} After about five evening check-ins, this is where you'll see what goes with your good days: which habits lift your mood, how
					sleep changes things, and what keeps coming up.
				</p>
				<div class="flex gap-1" aria-hidden="true">
					{#each Array.from({ length: 5 }, (_, i) => i) as i (i)}
						<span class="h-1.5 flex-1 rounded-full {i < Math.min(p.moodDays, 5) ? 'bg-accent' : 'bg-line'}"></span>
					{/each}
				</div>
			</div>
		{/if}
	</Section>

	<Section title="Look back">
		<ul class="rows">
			{#each LOOK as l (l.href)}
				<li>
					<a href={l.href} class="row">
						<span class="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-well text-muted"><Icon name={l.icon} size={18} /></span>
						<span class="min-w-0 flex-1">
							<span class="block leading-snug font-medium">{l.label}</span>
							<span class="block truncate text-sm text-muted">{l.href === '/reviews' && data.review ? `Your latest ${data.review.kind === 'month' ? 'month' : 'week'} is ready` : l.hint}</span>
						</span>
						<Icon name="right" size={18} class="shrink-0 text-faint" />
					</a>
				</li>
			{/each}
		</ul>
	</Section>
</main>
