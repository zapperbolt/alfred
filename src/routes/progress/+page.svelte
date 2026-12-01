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
	// This month as a line: one dot per day so far, how many habits you did.
	const mo = $derived(m.month);
	const top = $derived(Math.max(1, mo.habits, ...mo.points.map((p) => p.done)));
	const ticks = $derived(top <= 6 ? Array.from({ length: top + 1 }, (_, i) => i) : [0, Math.round(top / 2), top]);
	const xAt = (i: number) => (mo.days > 1 ? (i / (mo.days - 1)) * 100 : 0);
	const yAt = (n: number) => 100 - (n / top) * 100;
	const line = $derived(mo.points.map((p, i) => `${i ? 'L' : 'M'}${xAt(i)} ${yAt(p.done)}`).join(' '));
	const area = $derived(mo.points.length > 1 ? `${line} L${xAt(mo.points.length - 1)} 100 L0 100 Z` : '');
	const monthTotal = $derived(mo.points.reduce((a, p) => a + p.done, 0));
	const best = $derived(Math.max(0, ...mo.points.map((p) => p.done)));
	const monthName = $derived(new Date(`${data.today}T12:00:00Z`).toLocaleString('en-GB', { month: 'long', timeZone: 'UTC' }));
	const X_DAYS = $derived([1, 8, 15, 22, mo.days]);

	const learned = $derived(p.mood.length + p.measured.length + p.together.length + p.themes.length);
	const LOOK: { href: string; label: string; hint: string; icon: IconName }[] = [
		{ href: '/reviews', label: 'Week and month reviews', hint: 'Your weeks, looked back on', icon: 'book' },
		{ href: '/timeline', label: 'Timeline', hint: 'Your life in order', icon: 'timeline' },
		{ href: '/ask', label: 'Ask your journal', hint: 'Search or ask about your own words', icon: 'keyboard' }
	];
</script>

<svelte:head><title>Progress · Alfred</title></svelte:head>

<main class="page wide">
	<PageHeader title="Progress" subtitle="What showing up is adding up to." />
	{#if data.becoming.length}
		<section class="flex flex-col gap-2" aria-label="Who you are becoming">
			<span class="eyebrow">Becoming</span>
			<ul class="flex flex-col gap-1">
				{#each data.becoming as g (g.id)}<li><a href="/goals/{g.id}" class="serif text-xl leading-snug hover:text-accent">{g.identity}</a></li>{/each}
			</ul>
		</section>
	{:else}
		<a href="/goals" class="card flex items-center justify-between gap-3 text-sm">
			<span><span class="font-semibold">Who are you becoming?</span> <span class="text-muted">Add a line to a goal, in your words.</span></span>
			<Icon name="right" size={16} class="shrink-0 text-faint" />
		</a>
	{/if}
	<div class="dash">
	<div>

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
			<div class="flex flex-col gap-2">
				<div class="flex items-baseline justify-between gap-3">
					<span class="text-sm font-semibold">{monthName}</span>
					<span class="text-sm text-muted">{monthTotal} done{best ? ` · best day ${best}` : ''}</span>
				</div>
				<div class="grid grid-cols-[1.25rem_minmax(0,1fr)] gap-x-2">
					<div class="relative h-40 lg:h-56" aria-hidden="true">
						{#each ticks as t (t)}
							<span class="absolute right-0 -translate-y-1/2 text-[0.6875rem] text-faint tabular-nums" style="top: {yAt(t)}%">{t}</span>
						{/each}
					</div>
					<div class="relative h-40 lg:h-56">
						<svg class="absolute inset-0 h-full w-full overflow-visible" viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label="{monthName}: habits done each day, {monthTotal} in all">
							{#each ticks as t (t)}
								<line x1="0" x2="100" y1={yAt(t)} y2={yAt(t)} stroke="var(--color-line)" stroke-width="1" vector-effect="non-scaling-stroke" />
							{/each}
							{#if area}<path d={area} fill="var(--color-accent)" opacity="0.08" />{/if}
							<path d={line} fill="none" stroke="var(--color-accent)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke" />
							{#each mo.points as p, i (p.date)}
								<path d="M{xAt(i)} {yAt(p.done)} h0" stroke="var(--color-accent)" stroke-width={p.date === data.today ? 10 : 6} stroke-linecap="round" vector-effect="non-scaling-stroke"
									><title>{Number(p.date.slice(8))} {monthName}: {p.done}</title></path
								>
							{/each}
						</svg>
					</div>
					<span></span>
					<div class="relative mt-1.5 h-4" aria-hidden="true">
						{#each X_DAYS as d (d)}
							<span class="absolute -translate-x-1/2 text-[0.6875rem] text-faint tabular-nums" style="left: {xAt(d - 1)}%">{d}</span>
						{/each}
					</div>
				</div>
				<p class="text-xs text-muted">Habits done each day this month.</p>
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

	</div>
	<div>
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
	</div>
	</div>
</main>
