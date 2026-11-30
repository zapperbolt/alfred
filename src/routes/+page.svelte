<script lang="ts">
	import { onMount } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import { api } from '$lib/client/api';
	import { checkin } from '$lib/client/checkin.svelte';
	import { shouldAutoOpen } from '$lib/client/checkin-draft';
	import { addDays } from '$lib/time';
	import { shortDate } from '$lib/dates';
	import { renderMarkdownSafe } from '$lib/markdown';
	import MorningFlow from '$lib/components/MorningFlow.svelte';
	import PromptLine from '$lib/components/PromptLine.svelte';
	import WeekInWords from '$lib/components/WeekInWords.svelte';
	import WelcomeBack from '$lib/components/WelcomeBack.svelte';
	import Check from '$lib/components/ui/Check.svelte';
	import Icon from '$lib/components/ui/Icon.svelte';
	import Section from '$lib/components/ui/Section.svelte';

	let { data } = $props();

	const longDate = $derived(new Date(`${data.date}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }));
	let undoTask = $state<string | null>(null);
	let morningOpen = $state(false);

	const priorities = $derived(data.morning.day?.priorities ?? []);
	const openCheckin = () => checkin.show(data.date, data.intention?.body ?? null, priorities.map((p) => ({ ...p })));
	const candidates = $derived([...data.overdue, ...data.openToday]);

	// Each check-in opens itself once: the morning one before noon, the evening one after 18:00.
	$effect(() => {
		if (shouldAutoOpen(data.checkin, data.date)) openCheckin();
	});
	$effect(() => {
		if (data.morning.status !== 'due') return;
		try {
			if (localStorage.getItem(`morning-auto:${data.today}`)) return;
			localStorage.setItem(`morning-auto:${data.today}`, '1');
			morningOpen = true;
		} catch {
			/* storage unavailable: open from the card instead */
		}
	});
	// Opened from a reminder.
	onMount(() => {
		const q = page.url.searchParams;
		if (q.get('checkin') === '1' && data.checkin !== 'done') openCheckin();
		if (q.get('morning') === '1' && data.morning.status === 'due') morningOpen = true;
	});

	async function setTask(id: string, body: Record<string, unknown>) {
		await api.patch('tasks', id, body);
		await invalidateAll();
	}
	async function complete(id: string) {
		await api.patch('tasks', id, { status: 'done' });
		undoTask = id;
		setTimeout(() => (undoTask === id ? (undoTask = null) : null), 5000);
		await invalidateAll();
	}
	async function undoComplete() {
		if (!undoTask) return;
		await api.patch('tasks', undoTask, { status: 'todo' });
		undoTask = null;
		await invalidateAll();
	}
	async function toggleThree(p: { task_id: string; done: boolean }) {
		await setTask(p.task_id, { status: p.done ? 'todo' : 'done' });
	}
	async function drop(id: string) {
		await api.remove('tasks', id);
		await invalidateAll();
	}
	async function tick(id: string) {
		await api.toggleHabit(id, data.today);
		await invalidateAll();
	}
	async function followUp(id: string, answer: 'done' | 'still_on' | 'let_go') {
		await api.post('/api/rituals', { action: 'follow-up', task_id: id, answer });
		await invalidateAll();
	}
	const hm = (min: number) => (min < 60 ? `${min}m` : `${Math.floor(min / 60)}h${min % 60 ? ` ${min % 60}m` : ''}`);
	const dayLabel = (d: string) =>
		d === addDays(data.today, 1) ? 'Tomorrow' : new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', timeZone: 'UTC' });
	const reviewLabel = $derived(data.review?.kind === 'month' ? 'Your month in review is ready' : 'Your week in review is ready');
</script>

<svelte:head><title>Alfred</title></svelte:head>

{#snippet events(list: typeof data.eventsToday, showDay: boolean)}
	<ul class="rows">
		{#each list as e (e.id + e.date)}
			<li>
				<a href={e.virtual && e.person_id ? `/people/${e.person_id}` : `/calendar?day=${e.date}&month=${e.date.slice(0, 7)}`} class="row">
					<span class="w-14 shrink-0 text-sm text-muted tabular-nums">{showDay ? dayLabel(e.date).slice(0, 3) : (e.time ?? 'All day')}</span>
					<span class="flex flex-1 flex-col">
						<span class="leading-snug">{e.title}</span>
						{#if e.person_name || (showDay && e.time) || e.age}
							<span class="text-xs text-muted">{[showDay && e.time, e.person_name && e.kind !== 'birthday' ? `with ${e.person_name}` : '', e.age ? `turns ${e.age}` : ''].filter(Boolean).join(' · ')}</span>
						{/if}
					</span>
					{#if ['deadline', 'exam'].includes(e.kind)}<span class="chip px-2.5 py-0.5 text-xs capitalize">{e.kind}</span>{/if}
				</a>
			</li>
		{/each}
	</ul>
{/snippet}

<main class="page">
	<header class="flex flex-col gap-1">
		<p class="eyebrow">{data.greeting}</p>
		<h1>{longDate}</h1>
	</header>

	{#if data.welcomeBack}
		<WelcomeBack lastPage={data.lastPage} overdueCount={data.overdueCount} />
	{/if}

	{#if data.mode === 'morning' && data.morning.status === 'due'}
		<button type="button" class="card flex w-full items-center gap-4 text-left" onclick={() => (morningOpen = true)}>
			<span class="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-accent text-page"><Icon name="sun" /></span>
			<span class="flex flex-1 flex-col"><span class="font-semibold">Morning check-in</span><span class="text-sm text-muted">Pick your three · about a minute</span></span>
			<Icon name="right" class="text-faint" />
		</button>
	{:else if data.mode === 'evening'}
		{#if data.checkin === 'done'}
			<a href="/journal" class="card flex items-center gap-4">
				<span class="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent"><Icon name="check" /></span>
				<span class="flex flex-col"><span class="font-semibold">Tonight's check-in is done</span><span class="text-sm text-muted">Read it in your journal</span></span>
			</a>
		{:else}
			<button type="button" class="card flex w-full items-center gap-4 text-left" onclick={openCheckin}>
				<span class="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-ink text-page"><Icon name="moon" /></span>
				<span class="flex flex-1 flex-col"><span class="font-semibold">Evening check-in</span><span class="text-sm text-muted">A few questions · about 2 minutes</span></span>
				<Icon name="right" class="text-faint" />
			</button>
		{/if}
	{:else if data.mode === 'day'}
		<PromptLine prompt={data.prompt} />
	{/if}

	{#if priorities.length}
		<Section title="Your three" card>
			<ul class="rows">
				{#each priorities as p, i (p.task_id)}
					<li class="row">
						<Check checked={p.done} label="{p.done ? 'Reopen' : 'Complete'} {p.title}" onclick={() => toggleThree(p)} />
						<span class="serif w-4 text-accent">{i + 1}</span>
						<span class="flex-1 leading-snug {p.done ? 'text-muted line-through' : ''}">{p.title}</span>
					</li>
				{/each}
			</ul>
			{#if data.morning.day?.obstacle}<p class="text-sm text-muted">Watch out for: {data.morning.day.obstacle}</p>{/if}
		</Section>
	{/if}

	{#if data.overview?.fromLastNight}
		<a href="/journal/{data.overview.fromLastNight.journal_id}" class="flex flex-col gap-1 rounded-2xl bg-well px-4 py-3">
			<span class="text-xs font-semibold text-muted">Last night you said you'd do differently</span>
			<span class="serif leading-snug">“{data.overview.fromLastNight.text}”</span>
		</a>
	{/if}

	{#if data.nudges.length}
		<section class="flex flex-col gap-2" aria-label="Alfred is keeping an eye on">
			{#each data.nudges as n (n.key)}
				<a href={n.href} class="flex items-start gap-3 rounded-2xl border border-line bg-card px-4 py-3">
					<span class="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-accent"></span>
					<span class="flex-1 text-[0.9375rem] leading-snug">{n.text}</span>
					<Icon name="right" size={18} class="mt-0.5 text-faint" />
				</a>
			{/each}
		</section>
	{/if}

	{#each data.followUps as t (t.id)}
		<Section card>
			<p class="text-sm text-muted">You asked to be held to this</p>
			<p class="serif text-xl leading-snug">“{t.title}”</p>
			<div class="grid grid-cols-3 gap-2">
				<button type="button" class="btn-ghost px-2" onclick={() => followUp(t.id, 'done')}>Done</button>
				<button type="button" class="btn-ghost px-2" onclick={() => followUp(t.id, 'still_on')}>Still on</button>
				<button type="button" class="btn-ghost px-2" onclick={() => followUp(t.id, 'let_go')}>Let go</button>
			</div>
		</Section>
	{/each}

	{#if data.weekInWords}<WeekInWords week={data.weekInWords} />{/if}

	{#if data.noticedCount}
		<a href="/inbox?waiting=1" class="card flex items-center justify-between py-4">
			<span>Alfred noticed {data.noticedCount} {data.noticedCount === 1 ? 'thing' : 'things'}</span>
			<Icon name="right" class="text-faint" />
		</a>
	{/if}
	{#if data.review}
		<a href="/reviews" class="card flex items-center justify-between py-4">
			<span>{reviewLabel}</span>
			<Icon name="right" class="text-faint" />
		</a>
	{/if}

	{#if data.eventsToday.length}
		<Section title="On today">{@render events(data.eventsToday, false)}</Section>
	{/if}

	{#if data.overdue.length}
		<Section title="From before">
			<ul class="rows">
				{#each data.overdue as t (t.id)}
					<li class="flex flex-col gap-2 py-3">
						<span class="flex items-baseline justify-between gap-3">
							<span class="leading-snug">{t.title}</span>
							<span class="shrink-0 text-xs text-muted">{shortDate(t.due_date ?? data.today)}</span>
						</span>
						<span class="grid grid-cols-4 gap-2">
							<button type="button" class="chip justify-center px-2" onclick={() => setTask(t.id, { due_date: data.today })}>Today</button>
							<button type="button" class="chip justify-center px-2" onclick={() => setTask(t.id, { due_date: addDays(data.today, 1) })}>Tomorrow</button>
							<button type="button" class="chip justify-center px-2" onclick={() => setTask(t.id, { due_date: null })}>Someday</button>
							<button type="button" class="chip justify-center px-2" onclick={() => drop(t.id)}>Drop</button>
						</span>
					</li>
				{/each}
			</ul>
		</Section>
	{/if}

	{#if data.openToday.length}
		<Section title="To do today">
			<ul class="rows">
				{#each data.openToday as t (t.id)}
					<li class="row">
						<Check label="Complete {t.title}" onclick={() => complete(t.id)} />
						<a href="/tasks?open={t.id}" class="flex-1 leading-snug">{t.title}</a>
						{#if t.estimate_min}<span class="text-xs text-muted tabular-nums">{hm(t.estimate_min)}</span>{/if}
					</li>
				{/each}
			</ul>
			{#if undoTask}<p class="text-sm text-muted" role="status">Done. <button type="button" class="btn-text accent" onclick={undoComplete}>Undo</button></p>{/if}
			{#if data.plannedMin}
				<p class="text-sm {data.plannedMin > data.dayHours * 60 ? 'text-accent' : 'text-muted'}">
					{#if data.plannedMin > data.dayHours * 60}
						About {hm(data.plannedMin)} planned, more than the {data.dayHours} hours you have. What can move?
					{:else}
						About {hm(data.plannedMin)} planned of your {data.dayHours} hours.
					{/if}
				</p>
			{/if}
		</Section>
	{/if}

	{#if data.habitsToday.length}
		<Section title="Habits today">
			<ul class="flex flex-wrap gap-2">
				{#each data.habitsToday as h (h.id)}
					<li>
						{#if h.unit}
							<a href="/habits" class="chip" aria-label="{h.name}: log a number">
								{h.name}
								<span class="text-muted">{h.valueToday ?? '–'}{h.target_value ? `/${h.target_value}` : ''} {h.unit}</span>
							</a>
						{:else}
							<button type="button" class="chip" aria-pressed={h.doneToday} onclick={() => tick(h.id)}>
								{#if h.doneToday}<Icon name="check" size={16} class="text-accent" />{/if}
								{h.name}
								{#if h.schedule === 'weekly'}<span class="text-muted">{h.week.done}/{h.week.target}</span>{/if}
							</button>
						{/if}
					</li>
				{/each}
			</ul>
		</Section>
	{/if}

	{#if data.comingUp.length}
		<Section title="Coming up">{@render events(data.comingUp, true)}</Section>
	{/if}

	{#if data.important.length}
		<Section title="Important">
			<ul class="rows">
				{#each data.important as n (n.id)}
					<li><a href="/notes?open={n.id}" class="row"><Icon name="star" size={18} class="text-accent" /><span class="flex-1">{n.title}</span></a></li>
				{/each}
			</ul>
		</Section>
	{/if}

	{#if data.reflection && (data.reflection.learnings || data.reflection.briefing)}
		<details class="card group">
			<summary class="flex cursor-pointer list-none items-center justify-between"><span class="font-semibold">From yesterday</span><Icon name="right" class="text-faint transition-transform group-open:rotate-90" /></summary>
			<div class="mt-3 flex flex-col gap-3 text-[0.9375rem] leading-relaxed [&_li]:mt-1 [&_ul]:list-disc [&_ul]:pl-5">
				{#if data.reflection.learnings}{@html renderMarkdownSafe(data.reflection.learnings)}{/if}
			</div>
		</details>
	{/if}

	{#each data.onThisDay as group (group.label)}
		{#each group.entries.slice(0, 1) as e (e.id)}
			<a href="/journal/{e.id}" class="flex flex-col gap-1">
				<span class="eyebrow">{group.label}</span>
				<span class="serif line-clamp-3 text-lg leading-snug">“{e.body}”</span>
			</a>
		{/each}
	{/each}
</main>

<MorningFlow bind:open={morningOpen} {candidates} today={data.today} />
