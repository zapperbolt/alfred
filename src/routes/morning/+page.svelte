<script lang="ts">
	// The morning overview: the whole day on one page. Your words from last
	// night, what is on the clock, your three, habits and the week's commitments.
	import { categoryOf, clock } from '$lib/blocks';
	import { sheet } from '$lib/client/sheet.svelte';
	import MorningFlow from '$lib/components/MorningFlow.svelte';
	import Icon from '$lib/components/ui/Icon.svelte';
	import Section from '$lib/components/ui/Section.svelte';

	let { data } = $props();
	let morningOpen = $state(false);

	const longDate = $derived(new Date(`${data.today}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }));
	const dayLabel = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' });
	const WHEN = { morning: 'Morning', anytime: 'Any time', evening: 'Evening' } as const;
	const answer = () => data.question && sheet.answer(data.question.capture_id, data.question.question);
	const empty = $derived(!data.timeline.length && !data.habits.length && !data.tasks.length && !data.held.length && !data.lastNight && !data.question && !data.three.day);
</script>

<svelte:head><title>Your morning · Alfred</title></svelte:head>

<main class="page wide">
	<header class="flex flex-col gap-1">
		<p class="eyebrow">{data.greeting}</p>
		<h1>{longDate}</h1>
		{#if data.becoming.length}
			<p class="text-sm text-muted">
				Becoming {#each data.becoming as g, i (g.id)}{i ? ' · ' : ''}<a href="/goals/{g.id}" class="text-ink hover:text-accent">{g.identity}</a>{/each}
			</p>
		{/if}
	</header>

	<div class="dash">
		<div>
			{#if data.lastNight || data.question}
				<section class="card flex flex-col gap-4" aria-label="From you">
					{#if data.lastNight}
						<div class="flex flex-col gap-1">
							<span class="text-xs font-semibold text-muted">Last night you said you'd do differently</span>
							<span class="serif text-lg leading-snug break-words">{data.lastNight}</span>
						</div>
					{/if}
					{#if data.question}
						<div class="flex flex-col gap-1 {data.lastNight ? 'border-t border-line pt-3' : ''}">
							<span class="text-xs font-semibold tracking-wide text-accent uppercase">Alfred asked</span>
							<span class="text-sm text-muted">You said “{data.question.quote}”.</span>
							<span class="serif text-lg leading-snug break-words">{data.question.question}</span>
							<button type="button" class="btn-text -ml-1 flex items-center gap-1.5 self-start text-sm" onclick={answer}><Icon name="mic" size={16} />Answer</button>
						</div>
					{/if}
				</section>
			{/if}

			<Section title="Your three" card>
				{#if data.three.day?.priorities.length}
					<ul class="flex flex-col gap-2">
						{#each data.three.day.priorities as p (p.task_id)}
							<li class="flex items-center gap-2.5">
								<span class="h-2 w-2 shrink-0 rounded-full {p.done ? 'bg-accent' : 'border-[1.5px] border-accent'}"></span>
								<span class="leading-snug break-words {p.done ? 'text-muted line-through' : ''}">{p.title}</span>
							</li>
						{/each}
					</ul>
					{#if data.three.day.obstacle}<p class="text-sm text-muted">Watch out for: {data.three.day.obstacle}</p>{/if}
				{:else if data.three.status === 'done'}
					<p class="text-sm text-muted">You planned without picking three today.</p>
				{:else}
					<p class="text-sm text-muted">What three things would make today count?</p>
				{/if}
				{#if data.three.status === 'due'}
					<button type="button" class="btn w-full" onclick={() => (morningOpen = true)}><Icon name="sun" size={18} />Pick your three</button>
				{/if}
			</Section>

			<Section title="On the clock">
				{#snippet action()}<a href="/calendar?day={data.today}" class="btn-text text-sm">Plan hours</a>{/snippet}
				{#if data.timeline.length}
					<ul class="rows">
						{#each data.timeline as t (t.kind + t.id)}
							<li>
								<a href="/calendar?day={data.today}" class="row">
									<span class="w-24 shrink-0 text-sm text-muted tabular-nums">
										{t.start_min === null ? 'All day' : t.end_min === null ? clock(t.start_min) : `${clock(t.start_min)}–${clock(t.end_min)}`}
									</span>
									{#if t.kind === 'block'}
										<span class="h-2.5 w-2.5 shrink-0 rounded-full" style="background: {categoryOf(t.category ?? 'other').colour}"></span>
									{:else}
										<Icon name="calendar" size={14} class="shrink-0 text-faint" />
									{/if}
									<span class="min-w-0 flex-1 leading-snug break-words {t.done ? 'text-muted line-through' : ''}">{t.title}</span>
								</a>
							</li>
						{/each}
					</ul>
				{:else}
					<a href="/calendar?day={data.today}" class="flex items-center justify-between gap-3 rounded-xl bg-well/70 px-3 py-2.5 text-sm">
						<span>Nothing on the clock yet. Put your day in hours</span>
						<Icon name="right" size={16} class="shrink-0 text-faint" />
					</a>
				{/if}
			</Section>
		</div>

		<div>
			{#if data.habits.length}
				<Section title="Habits today">
					{#snippet action()}<a href="/" class="btn-text text-sm">Tick on Today</a>{/snippet}
					<ul class="rows">
						{#each data.habits as h (h.id)}
							<li class="row">
								<span class="min-w-0 flex-1 leading-snug break-words {h.done ? 'text-muted line-through' : ''}">{h.name}</span>
								<span class="shrink-0 text-xs text-muted">{WHEN[h.time_of_day]}</span>
							</li>
						{/each}
					</ul>
				</Section>
			{/if}

			{#if data.tasks.length || data.fromBefore}
				<Section title="Due today">
					{#snippet action()}<a href="/tasks" class="btn-text text-sm">Tasks</a>{/snippet}
					{#if data.tasks.length}
						<ul class="rows">
							{#each data.tasks as t (t.id)}
								<li class="row"><span class="min-w-0 flex-1 leading-snug break-words {t.done ? 'text-muted line-through' : ''}">{t.title}</span></li>
							{/each}
						</ul>
					{/if}
					{#if data.fromBefore}<p class="text-sm text-muted">{data.fromBefore} more from before, whenever you're ready.</p>{/if}
				</Section>
			{/if}

			{#if data.held.length}
				<Section title="Held this week">
					<ul class="rows">
						{#each data.held as h (h.id)}
							<li class="row flex-col items-start gap-0.5">
								<span class="leading-snug break-words">{h.title}</span>
								{#if h.if_then}<span class="text-sm text-muted">{h.if_then}</span>{/if}
							</li>
						{/each}
					</ul>
				</Section>
			{/if}

			{#if data.comingUp.length}
				<Section title="Coming up">
					<ul class="rows">
						{#each data.comingUp as e (e.id + e.date)}
							<li>
								<a href="/calendar?day={e.date}" class="row">
									<span class="w-14 shrink-0 text-sm text-muted">{dayLabel(e.date)}</span>
									<span class="min-w-0 flex-1 leading-snug break-words">{e.title}</span>
									{#if e.time}<span class="shrink-0 text-sm text-muted tabular-nums">{e.time}</span>{/if}
								</a>
							</li>
						{/each}
					</ul>
				</Section>
			{/if}

			{#if empty}
				<p class="text-sm text-muted">A clear day. Pick your three, or tap the mic and say what today is for.</p>
			{/if}

			<a href="/" class="btn-text flex items-center gap-1 self-start text-sm">Go to Today<Icon name="right" size={16} /></a>
		</div>
	</div>
</main>

<MorningFlow bind:open={morningOpen} candidates={data.candidates} today={data.today} />
