<script lang="ts">
	import { goto, invalidateAll } from '$app/navigation';
	import { api, ApiError } from '$lib/client/api';
	import Check from '$lib/components/ui/Check.svelte';
	import EmptyState from '$lib/components/ui/EmptyState.svelte';
	import Icon from '$lib/components/ui/Icon.svelte';
	import MonthNav from '$lib/components/ui/MonthNav.svelte';
	import PageHeader from '$lib/components/ui/PageHeader.svelte';
	import Section from '$lib/components/ui/Section.svelte';
	import { addDays } from '$lib/time';
	import EventForm, { KINDS, type EventDraft } from './EventForm.svelte';
	import DayHours from './DayHours.svelte';

	let { data } = $props();

	const WEEKDAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
	const KIND_LABEL: Record<string, string> = Object.fromEntries(KINDS.map((k) => [k.id, k.label]));
	const EMPTY_DAY = { events: [], tasks: [], pages: [] };

	// The selected day moves at once; the URL follows so a reload lands in the same place.
	let selected = $state('');
	$effect.pre(() => {
		selected = data.day;
	});
	let adding = $state(false);
	let view = $state<'hours' | 'list'>('hours');
	$effect(() => {
		try {
			if (localStorage.getItem('calendar-view') === 'list') view = 'list';
		} catch {
			/* storage unavailable: hours */
		}
	});
	function setView(v: 'hours' | 'list') {
		view = v;
		try {
			localStorage.setItem('calendar-view', v);
		} catch {
			/* fine */
		}
	}
	let editId = $state<string | null>(null);
	let error = $state('');

	const cells = $derived.by(() => {
		const lead = (new Date(`${data.from}T12:00:00Z`).getUTCDay() + 6) % 7;
		const out: (string | null)[] = Array(lead).fill(null);
		for (let d = data.from; d <= data.to; d = addDays(d, 1)) out.push(d);
		while (out.length % 7) out.push(null);
		return out;
	});
	const day = $derived(data.days[selected] ?? EMPTY_DAY);
	const long = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
	const isCheckin = (tags: string) => tags.includes('"checkin"');

	type Occurrence = (typeof data.days)[string]['events'][number];
	type Page = (typeof data.days)[string]['pages'][number];
	const eventMeta = (e: Occurrence) =>
		[KIND_LABEL[e.kind] ?? e.kind, e.kind === 'birthday' && e.age ? `turns ${e.age}` : '', e.kind !== 'birthday' ? e.person_name : '', e.yearly && e.kind !== 'birthday' ? 'every year' : '']
			.filter(Boolean)
			.join(' · ');
	const pageTitle = (p: Page) => (isCheckin(p.tags) ? 'Evening check-in' : p.type === 'intention' ? 'One thing' : 'Journal page');
	const pageMeta = (p: Page) => [p.type !== 'reflection' && p.type !== 'intention' ? p.type.charAt(0).toUpperCase() + p.type.slice(1) : '', p.mood ? `Felt ${p.mood}/5` : ''].filter(Boolean).join(' · ');

	function go(params: { month: string; day?: string }) {
		if (params.month !== data.month) {
			adding = false;
			editId = null;
			error = '';
		}
		const u = new URLSearchParams(params.day ? { month: params.month, day: params.day } : { month: params.month });
		void goto(`?${u}`, { keepFocus: true, noScroll: true, replaceState: !!params.day });
	}
	function pick(d: string) {
		selected = d;
		adding = false;
		editId = null;
		error = '';
		go({ month: data.month, day: d });
	}

	async function act(p: Promise<unknown>): Promise<boolean> {
		error = '';
		let ok = true;
		try {
			await p;
		} catch (e) {
			error = e instanceof ApiError ? e.message : 'That did not save.';
			ok = false;
		}
		await invalidateAll();
		return ok;
	}
	const body = (d: EventDraft) => ({ title: d.title, date: d.date, time: d.time || null, kind: d.kind, yearly: d.yearly ? 1 : 0, person_id: d.person_id || null, details: d.details });

	async function add(d: EventDraft) {
		if (!(await act(api.create('events', body(d))))) return;
		adding = false;
		if (d.date === selected) return;
		if (d.date.startsWith(data.month)) pick(d.date);
		else go({ month: d.date.slice(0, 7), day: d.date });
	}
	async function update(id: string, d: EventDraft) {
		if (await act(api.patch('events', id, body(d)))) editId = null;
	}
	async function remove(id: string) {
		if (!confirm('Delete this event?')) return;
		if (await act(api.remove('events', id))) editId = null;
	}
	const toggleTask = (t: { id: string; status: string }) => act(api.patch('tasks', t.id, { status: t.status === 'done' ? 'todo' : 'done' }));
</script>

{#snippet eventRow(e: Occurrence)}
	<span class="w-14 shrink-0 self-start pt-0.5 text-sm leading-snug text-muted tabular-nums">{e.time ?? 'All day'}</span>
	<span class="flex min-w-0 flex-1 flex-col">
		<span class="leading-snug break-words">{e.title}</span>
		<span class="text-xs text-muted">{eventMeta(e)}</span>
		{#if e.details}<span class="mt-0.5 line-clamp-2 text-sm text-muted">{e.details}</span>{/if}
	</span>
{/snippet}

<svelte:head><title>Calendar · Alfred</title></svelte:head>

<main class="page wide">
	<PageHeader title="Calendar" back={{ href: '/more', label: 'More' }} />

	<div class="dash">
	<div class="flex flex-col gap-3">
		<MonthNav month={data.month} max="9999-12" onchange={(m) => go({ month: m })} />
		<div class="grid grid-cols-7 gap-1">
			{#each WEEKDAYS as w, i (i)}
				<span class="eyebrow pb-1 text-center" aria-hidden="true">{w}</span>
			{/each}
			{#each cells as d, i (d ?? `blank-${i}`)}
				{#if d}
					{@const info = data.days[d]}
					{@const isSel = d === selected}
					{@const hasEvents = !!info?.events.length}
					{@const hasTasks = !!info?.tasks.some((t) => t.status !== 'done')}
					{@const hasPages = !!info?.pages.length}
					<button
						type="button"
						class="flex aspect-square min-w-0 flex-col items-center justify-center gap-1 rounded-xl text-[0.9375rem] tabular-nums transition-colors
							{isSel ? 'bg-ink text-page' : 'hover:bg-well'}
							{d === data.today && !isSel ? 'ring-[1.5px] ring-accent ring-inset font-semibold text-accent' : ''}"
						aria-pressed={isSel}
						aria-current={d === data.today ? 'date' : undefined}
						aria-label={[long(d), hasEvents ? 'events' : '', hasTasks ? 'tasks due' : '', hasPages ? 'journal' : ''].filter(Boolean).join(', ')}
						onclick={() => pick(d)}
					>
						<span class="leading-none">{Number(d.slice(8))}</span>
						<span class="flex h-1.5 items-center gap-0.5" aria-hidden="true">
							{#if hasEvents}<span class="h-1.5 w-1.5 rounded-full bg-accent"></span>{/if}
							{#if hasTasks}<span class="h-1.5 w-1.5 rounded-full {isSel ? 'bg-page' : 'bg-ink'}"></span>{/if}
							{#if hasPages}<span class="h-1.5 w-1.5 rounded-full bg-faint"></span>{/if}
						</span>
					</button>
				{:else}
					<span aria-hidden="true"></span>
				{/if}
			{/each}
		</div>
	</div>

	<div>
	<Section title={long(selected)}>
		{#snippet action()}
			{#if !adding && view === 'list'}
				<button type="button" class="btn-text accent" onclick={() => ((adding = true), (editId = null))}><Icon name="plus" size={18} />Add event</button>
			{/if}
		{/snippet}

		<!-- Coach senate D17: tap a day, see its hours. The list stays one tap away. -->
		<div class="grid grid-cols-2 rounded-xl bg-well p-1" role="tablist" aria-label="Day view">
			{#each [['hours', 'Hours'], ['list', 'List']] as [id, label] (id)}
				<button type="button" role="tab" aria-selected={view === id} class="h-9 rounded-lg text-sm font-medium {view === id ? 'bg-card text-ink shadow-sm' : 'text-muted'}" onclick={() => setView(id as 'hours' | 'list')}>{label}</button>
			{/each}
		</div>

		{#if view === 'hours'}
			{#if selected === data.day}
				<DayHours date={selected} today={data.today} minuteNow={data.minuteNow} blocks={data.blocks} events={day.events} tray={data.tray} suggestion={data.suggestion} />
			{:else}
				<p class="text-sm text-muted">Loading the day…</p>
			{/if}
		{:else}

		{#if adding}
			<EventForm
				initial={{ title: '', date: selected, time: '', kind: 'event', yearly: false, person_id: '', details: '' }}
				today={data.today}
				people={data.people}
				onsave={add}
				oncancel={() => (adding = false)}
			/>
		{/if}
		{#if error}<p class="text-sm text-accent" role="alert">{error}</p>{/if}

		{#if !day.events.length && !day.tasks.length && !day.pages.length}
			{#if !adding}<EmptyState text="Nothing on this day." />{/if}
		{:else}
			<div class="flex flex-col gap-6">
				{#if day.events.length}
					<div>
						<h3 class="eyebrow mb-1">Events</h3>
						<ul class="rows">
							{#each day.events as e (e.id)}
								<li>
									{#if editId === e.id}
										<div class="py-3">
											<EventForm
												initial={{ title: e.title, date: e.date, time: e.time ?? '', kind: e.kind, yearly: !!e.yearly, person_id: e.person_id ?? '', details: e.details }}
												today={data.today}
												people={data.people}
												submitLabel="Save"
												onsave={(d) => update(e.id, d)}
												oncancel={() => (editId = null)}
												ondelete={() => remove(e.id)}
											/>
										</div>
									{:else if e.virtual}
										<a href="/people/{e.person_id}" class="row">{@render eventRow(e)}<Icon name="right" size={18} class="shrink-0 text-faint" /></a>
									{:else}
										<button type="button" class="row w-full text-left" onclick={() => ((editId = e.id), (adding = false))}>{@render eventRow(e)}</button>
									{/if}
								</li>
							{/each}
						</ul>
					</div>
				{/if}

				{#if day.tasks.length}
					<div>
						<h3 class="eyebrow mb-1">Tasks due</h3>
						<ul class="rows">
							{#each day.tasks as t (t.id)}
								<li class="row">
									<Check checked={t.status === 'done'} label="{t.status === 'done' ? 'Reopen' : 'Complete'} {t.title}" onclick={() => toggleTask(t)} />
									<span class="min-w-0 flex-1 leading-snug break-words {t.status === 'done' ? 'text-muted line-through' : ''}">{t.title}</span>
								</li>
							{/each}
						</ul>
					</div>
				{/if}

				{#if day.pages.length}
					<div>
						<h3 class="eyebrow mb-1">Journal</h3>
						<ul class="rows">
							{#each day.pages as p (p.id)}
								<li>
									<a href="/journal/{p.id}" class="row">
										<span class="flex min-w-0 flex-1 flex-col">
											<span class="leading-snug">{pageTitle(p)}</span>
											{#if pageMeta(p)}<span class="text-xs text-muted">{pageMeta(p)}</span>{/if}
										</span>
										<Icon name="right" size={18} class="shrink-0 text-faint" />
									</a>
								</li>
							{/each}
						</ul>
					</div>
				{/if}
			</div>
		{/if}
		{/if}
	</Section>
	</div>
	</div>
</main>
