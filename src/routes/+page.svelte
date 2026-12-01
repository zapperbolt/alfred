<script lang="ts">
	import { onMount } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import { api, ApiError } from '$lib/client/api';
	import { checkin } from '$lib/client/checkin.svelte';
	import { shouldAutoOpen } from '$lib/client/checkin-draft';
	import { addDays } from '$lib/time';
	import { shortDate } from '$lib/dates';
	import { renderMarkdownSafe } from '$lib/markdown';
	import MorningFlow from '$lib/components/MorningFlow.svelte';
	import PromptLine from '$lib/components/PromptLine.svelte';
	import WeekInWords from '$lib/components/WeekInWords.svelte';
	import WelcomeBack from '$lib/components/WelcomeBack.svelte';
	import HabitRow from '$lib/components/HabitRow.svelte';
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
	let showAllBefore = $state(false);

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

	// Every write: one at a time per item (no double taps), a kind line if it fails, then fresh data.
	let busy = $state<Record<string, boolean>>({});
	let oops = $state('');
	let oopsTimer: ReturnType<typeof setTimeout> | undefined;
	async function run(key: string, fn: () => Promise<unknown>): Promise<boolean> {
		if (busy[key]) return false;
		busy[key] = true;
		oops = '';
		let ok = true;
		try {
			await fn();
		} catch (e) {
			ok = false;
			oops = e instanceof ApiError && e.status < 500 ? e.message : "That didn't save. Try again in a moment.";
			clearTimeout(oopsTimer);
			oopsTimer = setTimeout(() => (oops = ''), 5000);
		}
		await invalidateAll();
		busy[key] = false;
		return ok;
	}
	const setTask = (id: string, body: Record<string, unknown>) => run(id, () => api.patch('tasks', id, body));
	async function complete(id: string) {
		if (await setTask(id, { status: 'done' })) {
			undoTask = id;
			setTimeout(() => (undoTask === id ? (undoTask = null) : null), 5000);
		}
	}
	async function undoComplete() {
		const id = undoTask;
		if (!id) return;
		undoTask = null;
		await setTask(id, { status: 'todo' });
	}
	const toggleThree = (p: { task_id: string; done: boolean }) => setTask(p.task_id, { status: p.done ? 'todo' : 'done' });
	const drop = (id: string) => run(id, () => api.remove('tasks', id));
	const tick = (id: string, min = false) => run(id, () => api.toggleHabit(id, data.today, min));
	function logValue(h: (typeof data.habitsToday)[number], input: HTMLInputElement) {
		const raw = input.value.trim().replace(',', '.');
		const value = raw === '' ? null : Number(raw);
		if (value !== null && !Number.isFinite(value)) {
			input.value = h.valueToday === null ? '' : String(h.valueToday);
			oops = 'That needs to be a number.';
			return;
		}
		if (value === h.valueToday) return;
		void run(h.id, () => api.post(`/api/habits/${h.id}/log`, { value, date: data.today }));
	}

	// Today in one number: habits asked of today and your three, done out of all.
	const doneCount = $derived(data.habitsToday.filter((h) => h.doneToday).length + priorities.filter((p) => p.done).length);
	const totalCount = $derived(data.habitsToday.length + priorities.length);
	const ring = $derived(totalCount ? doneCount / totalCount : 0);
	const m = $derived(data.momentum);
	const LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
	const daysWord = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`;
	const followUp = (id: string, answer: 'done' | 'still_on' | 'let_go') => run(id, () => api.post('/api/rituals', { action: 'follow-up', task_id: id, answer }));

	const hm = (min: number) => (min < 60 ? `${min}m` : `${Math.floor(min / 60)}h${min % 60 ? ` ${min % 60}m` : ''}`);
	// "Mon", "Tue": a short day that fits the time column ("Tomorrow" cut to three letters read as a name).
	const dayLabel = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' });
	const reviewLabel = $derived(data.review?.kind === 'month' ? 'Your month in review is ready' : 'Your week in review is ready');
</script>

<svelte:head><title>Alfred</title></svelte:head>

{#snippet events(list: typeof data.eventsToday, showDay: boolean)}
	<ul class="rows">
		{#each list as e (e.id + e.date)}
			<li>
				<a href={e.virtual && e.person_id ? `/people/${e.person_id}` : `/calendar?day=${e.date}&month=${e.date.slice(0, 7)}`} class="row">
					<span class="w-14 shrink-0 text-sm text-muted tabular-nums">{showDay ? dayLabel(e.date) : (e.time ?? 'All day')}</span>
					<span class="flex min-w-0 flex-1 flex-col">
						<span class="leading-snug break-words">{e.title}</span>
						{#if e.person_name || (showDay && e.time) || e.age}
							<span class="text-xs text-muted">{[showDay && e.time, e.person_name && e.kind !== 'birthday' ? `with ${e.person_name}` : '', e.age ? `turns ${e.age}` : ''].filter(Boolean).join(' · ')}</span>
						{/if}
					</span>
					{#if ['deadline', 'exam'].includes(e.kind)}<span class="chip h-6 shrink-0 px-2.5 text-xs capitalize">{e.kind}</span>{/if}
				</a>
			</li>
		{/each}
	</ul>
{/snippet}

<main class="page wide">
	<header class="flex flex-col gap-1">
		<p class="eyebrow">{data.greeting}</p>
		<h1>{longDate}</h1>
	</header>

	<div class="dash">
	<div>

	<section class="card flex flex-col gap-4" aria-label="Today at a glance">
		<div class="flex items-center gap-4">
			{#if totalCount}
				<svg viewBox="0 0 44 44" class="h-16 w-16 shrink-0 -rotate-90" role="img" aria-label="{doneCount} of {totalCount} done today">
					<circle cx="22" cy="22" r="19" fill="none" stroke="var(--color-line)" stroke-width="4" />
					<circle
						cx="22"
						cy="22"
						r="19"
						fill="none"
						opacity={ring ? 1 : 0}
						stroke="var(--color-accent)"
						stroke-width="4"
						stroke-linecap="round"
						pathLength="100"
						stroke-dasharray="{ring * 100} 100"
						class="transition-[stroke-dasharray] duration-500"
					/>
					<text x="22" y="22" transform="rotate(90 22 22)" text-anchor="middle" dominant-baseline="central" class="fill-ink text-[0.6875rem] font-semibold tabular-nums">{doneCount}/{totalCount}</text>
				</svg>
			{/if}
			<div class="flex min-w-0 flex-1 flex-col gap-0.5">
				{#if data.focus}
					<span class="text-xs font-semibold text-muted">Today's focus</span>
					<span class="serif text-lg leading-snug break-words">{data.focus.text}</span>
				{:else if totalCount && doneCount === totalCount}
					<span class="serif text-lg leading-snug">Everything for today is done.</span>
				{:else if totalCount}
					<span class="serif text-lg leading-snug">{totalCount - doneCount} left for today</span>
					<span class="text-sm text-muted">One at a time.</span>
				{:else}
					<span class="serif text-lg leading-snug">Add a habit or say what today is for.</span>
					<span class="text-sm text-muted">Tap the mic and talk, Alfred sorts it.</span>
				{/if}
			</div>
		</div>
		<div class="flex items-center justify-between gap-3 border-t border-line pt-3">
			<span class="text-sm text-muted">{m.shownUp ? `Shown up ${daysWord(m.shownUp)}` : 'Day one'}</span>
			<span class="grid grid-cols-7 gap-1.5" role="img" aria-label="This week: shown up {m.week.filter((d) => d.shown).length} of {m.week.filter((d) => !d.future).length} days so far">
				{#each m.week as d, i (d.date)}
					<span class="flex w-4 flex-col items-center gap-1">
						<span class="text-[0.625rem] leading-none {d.today ? 'font-semibold text-ink' : 'text-faint'}">{LETTERS[i]}</span>
						<span class="h-2.5 w-2.5 rounded-full {d.shown ? 'bg-accent' : d.today ? 'border-[1.5px] border-accent' : d.future ? 'border border-line' : 'bg-line'}"></span>
					</span>
				{/each}
			</span>
		</div>
	</section>

	{#if data.welcomeBack}
		<WelcomeBack lastPage={data.lastPage} overdueCount={data.overdueCount} />
	{/if}

	{#if data.mode === 'morning' && data.morning.status === 'due'}
		<button type="button" class="card flex w-full items-center gap-4 text-left" onclick={() => (morningOpen = true)}>
			<span class="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-accent text-page"><Icon name="sun" /></span>
			<span class="flex min-w-0 flex-1 flex-col"><span class="font-semibold">Morning check-in</span><span class="text-sm text-muted">Pick your three · about a minute</span></span>
			<Icon name="right" class="shrink-0 text-faint" />
		</button>
	{:else if data.mode === 'evening'}
		{#if data.checkin === 'done'}
			<a href="/journal" class="card flex items-center gap-4">
				<span class="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent"><Icon name="check" /></span>
				<span class="flex min-w-0 flex-1 flex-col"><span class="font-semibold">Tonight's check-in is done</span><span class="text-sm text-muted">Read it in your journal</span></span>
				<Icon name="right" class="shrink-0 text-faint" />
			</a>
		{:else}
			<button type="button" class="card flex w-full items-center gap-4 text-left" onclick={openCheckin}>
				<span class="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-ink text-page"><Icon name="moon" /></span>
				<span class="flex min-w-0 flex-1 flex-col"><span class="font-semibold">Evening check-in</span><span class="text-sm text-muted">A few questions · about 2 minutes</span></span>
				<Icon name="right" class="shrink-0 text-faint" />
			</button>
		{/if}
	{:else if data.mode === 'day'}
		<PromptLine prompt={data.prompt} />
	{/if}

	{#if data.habitsToday.length}
		<Section title="Habits">
			{#snippet action()}<a href="/habits" class="btn-text -mr-1 text-sm">Edit</a>{/snippet}
			<ul class="rows">
				{#each data.habitsToday as h (h.id)}
					<HabitRow {h} today={data.today} busy={busy[h.id]} ontick={(min) => tick(h.id, min)} onlog={(el) => logValue(h, el)} />
				{/each}
			</ul>
		</Section>
	{:else if !data.habitCount}
		<a href="/habits" class="card flex items-center gap-4">
			<span class="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-well text-muted"><Icon name="habit" /></span>
			<span class="flex min-w-0 flex-1 flex-col"><span class="font-semibold">Start a habit</span><span class="text-sm text-muted">Something small you'll do every day</span></span>
			<Icon name="right" class="shrink-0 text-faint" />
		</a>
	{/if}

	{#if priorities.length}
		<Section title="Your three" card>
			<ul class="rows">
				{#each priorities as p, i (p.task_id)}
					<li class="row">
						<Check checked={p.done} label="{p.done ? 'Reopen' : 'Complete'} {p.title}" onclick={() => toggleThree(p)} />
						<span class="serif w-4 shrink-0 text-accent">{i + 1}</span>
						<span class="min-w-0 flex-1 leading-snug break-words {p.done ? 'text-muted line-through' : ''}">{p.title}</span>
					</li>
				{/each}
			</ul>
			{#if data.morning.day?.obstacle}<p class="text-sm text-muted">Watch out for: {data.morning.day.obstacle}</p>{/if}
		</Section>
	{/if}

	{#if data.eventsToday.length}
		<Section title="On today">{@render events(data.eventsToday, false)}</Section>
	{/if}

	{#if data.overdue.length}
		<Section title="From before">
			<ul class="rows">
				{#each showAllBefore ? data.overdue : data.overdue.slice(0, 3) as t (t.id)}
					<li class="flex flex-col gap-2 py-3">
						<span class="flex items-baseline justify-between gap-3">
							<span class="min-w-0 leading-snug break-words">{t.title}</span>
							<span class="shrink-0 text-xs text-muted">{shortDate(t.due_date ?? data.today)}</span>
						</span>
						<span class="grid grid-cols-4 gap-1.5" role="group" aria-label="Move {t.title}">
							<button type="button" class="chip justify-center px-1 text-[0.8125rem]" disabled={busy[t.id]} onclick={() => setTask(t.id, { due_date: data.today })}>Today</button>
							<button type="button" class="chip justify-center px-1 text-[0.8125rem]" disabled={busy[t.id]} onclick={() => setTask(t.id, { due_date: addDays(data.today, 1) })}>Tomorrow</button>
							<button type="button" class="chip justify-center px-1 text-[0.8125rem]" disabled={busy[t.id]} onclick={() => setTask(t.id, { due_date: null })}>Someday</button>
							<button type="button" class="chip justify-center px-1 text-[0.8125rem]" disabled={busy[t.id]} onclick={() => drop(t.id)}>Drop</button>
						</span>
					</li>
				{/each}
			</ul>
			{#if data.overdue.length > 3 && !showAllBefore}
				<button type="button" class="btn-text self-start" onclick={() => (showAllBefore = true)}>Show {data.overdue.length - 3} more</button>
			{/if}
		</Section>
	{/if}

	{#if data.openToday.length}
		<Section title="To do today">
			<ul class="rows">
				{#each data.openToday as t (t.id)}
					<li class="row">
						<Check label="Complete {t.title}" onclick={() => complete(t.id)} />
						<a href="/tasks?open={t.id}" class="flex min-h-11 min-w-0 flex-1 items-center leading-snug break-words">{t.title}</a>
						{#if t.estimate_min}<span class="shrink-0 text-xs text-muted tabular-nums">{hm(t.estimate_min)}</span>{/if}
					</li>
				{/each}
			</ul>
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

	</div>
	<div>
	{#if data.nudges.length}
		<section class="flex flex-col gap-2" aria-label="Alfred is keeping an eye on">
			{#each data.nudges as n (n.key)}
				<a href={n.href} class="card flex items-start gap-3 px-4 py-3">
					<span class="mt-[0.4375rem] h-2 w-2 shrink-0 rounded-full bg-accent"></span>
					<span class="min-w-0 flex-1 text-[0.9375rem] leading-snug">{n.text}</span>
					<Icon name="right" size={18} class="mt-px shrink-0 text-faint" />
				</a>
			{/each}
		</section>
	{/if}

	{#each data.followUps as t (t.id)}
		<Section card>
			<p class="text-sm text-muted">You asked to be held to this</p>
			<p class="serif -mt-1 text-xl leading-snug break-words">“{t.title}”</p>
			<div class="grid grid-cols-3 gap-2">
				<button type="button" class="btn-ghost px-2" disabled={busy[t.id]} onclick={() => followUp(t.id, 'done')}>Done</button>
				<button type="button" class="btn-ghost px-2" disabled={busy[t.id]} onclick={() => followUp(t.id, 'still_on')}>Still on</button>
				<button type="button" class="btn-ghost px-2" disabled={busy[t.id]} onclick={() => followUp(t.id, 'let_go')}>Let go</button>
			</div>
		</Section>
	{/each}

	{#if data.weekInWords}<WeekInWords week={data.weekInWords} />{/if}

	{#if data.noticedCount}
		<a href="/inbox?waiting=1" class="card flex items-center justify-between gap-4 py-4">
			<span>Alfred noticed {data.noticedCount} {data.noticedCount === 1 ? 'thing' : 'things'}</span>
			<Icon name="right" class="shrink-0 text-faint" />
		</a>
	{/if}
	{#if data.review}
		<a href="/reviews" class="card flex items-center justify-between gap-4 py-4">
			<span>{reviewLabel}</span>
			<Icon name="right" class="shrink-0 text-faint" />
		</a>
	{/if}

	{#if data.comingUp.length}
		<Section title="Coming up">{@render events(data.comingUp, true)}</Section>
	{/if}

	{#if data.important.length}
		<Section title="Important">
			<ul class="rows">
				{#each data.important as n (n.id)}
					<li><a href="/notes?open={n.id}" class="row"><Icon name="star" size={18} class="shrink-0 text-accent" /><span class="min-w-0 flex-1 truncate">{n.title}</span></a></li>
				{/each}
			</ul>
		</Section>
	{/if}

	{#if data.reflection?.learnings}
		<details class="card group">
			<summary class="-my-2 flex min-h-11 cursor-pointer list-none items-center justify-between [&::-webkit-details-marker]:hidden">
				<span class="font-semibold">From yesterday</span><Icon name="right" class="text-faint transition-transform group-open:rotate-90" />
			</summary>
			<div class="mt-3 flex flex-col gap-3 text-[0.9375rem] leading-relaxed break-words [&_li]:mt-1 [&_ul]:list-disc [&_ul]:pl-5">
				{@html renderMarkdownSafe(data.reflection.learnings)}
			</div>
		</details>
	{/if}

	{#each data.onThisDay as group (group.label)}
		{#each group.entries.slice(0, 1) as e (e.id)}
			<a href="/journal/{e.id}" class="flex flex-col gap-1">
				<span class="eyebrow">{group.label}</span>
				<span class="serif line-clamp-3 text-lg leading-snug break-words">“{e.body}”</span>
			</a>
		{/each}
	{/each}
	</div>
	</div>
</main>

{#if oops}
	<p class="toast" role="alert">{oops}<button type="button" onclick={() => (oops = '')}>OK</button></p>
{:else if undoTask}
	<p class="toast" role="status">Done<button type="button" onclick={undoComplete}>Undo</button></p>
{/if}

<MorningFlow bind:open={morningOpen} {candidates} today={data.today} />
