<script lang="ts">
	// A day on the clock (coach senate D16–D22). Tap an empty hour to add a block,
	// tap a block to change it, tick it when it's done. "Push the rest" moves the
	// rest of the day later in one go, with Undo. Nothing is placed for you, and a
	// day without blocks is just an empty day.
	import { invalidateAll } from '$app/navigation';
	import { api, ApiError } from '$lib/client/api';
	import { CATEGORIES, categoryOf, clock } from '$lib/blocks';
	import Icon from '$lib/components/ui/Icon.svelte';

	type Block = { id: string; start_min: number; end_min: number; title: string; category: string; habit_id: string | null; task_id: string | null; done: boolean };
	type Timed = { id: string; title: string; time: string | null };
	type TrayItem = { title: string; task_id: string | null; habit_id: string | null; category: string };

	let {
		date,
		today,
		minuteNow,
		blocks,
		events = [],
		tray = [],
		suggestion = null
	}: { date: string; today: string; minuteNow: number; blocks: Block[]; events?: Timed[]; tray?: TrayItem[]; suggestion?: string | null } = $props();

	const HOUR_PX = 56;
	const isToday = $derived(date === today);
	const isPast = $derived(date < today);
	const firstHour = $derived(Math.max(0, Math.min(6, ...blocks.map((b) => Math.floor(b.start_min / 60)), ...events.filter((e) => e.time).map((e) => Number(e.time!.slice(0, 2))))));
	const hours = $derived(Array.from({ length: 24 - firstHour }, (_, i) => firstHour + i));
	const top = (min: number) => ((min - firstHour * 60) / 60) * HOUR_PX;
	const done = $derived(blocks.filter((b) => b.done).length);
	// A block that ran over: ended already today and not ticked. Offered more time, never called late.
	const overran = $derived(isToday ? blocks.find((b) => !b.done && b.end_min <= minuteNow && blocks.some((x) => !x.done && x.start_min >= b.start_min)) : undefined);

	type Draft = { id: string | null; title: string; category: string; start: number; end: number; task_id: string | null; habit_id: string | null };
	let draft = $state<Draft | null>(null);
	let busy = $state(false);
	let error = $state('');
	let undo = $state<{ id: string; start_min: number; end_min: number }[] | null>(null);
	let undoTimer: ReturnType<typeof setTimeout> | undefined;

	const toTime = (min: number) => clock(Math.min(min, 1439));
	const fromTime = (v: string) => {
		const [h, m] = v.split(':').map(Number);
		return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : null;
	};
	/** A new block opens ready to type its name. */
	const focusIfEmpty = (el: HTMLInputElement) => {
		if (!el.value) el.focus();
	};
	const snap = (min: number) => Math.max(0, Math.min(1440, Math.round(min / 15) * 15));

	function openNew(start: number, prefill: Partial<Draft> = {}) {
		error = '';
		const s = snap(start);
		draft = { id: null, title: '', category: 'other', start: Math.min(s, 1380), end: Math.min(s + 60, 1440), task_id: null, habit_id: null, ...prefill };
	}
	function openEdit(b: Block) {
		error = '';
		draft = { id: b.id, title: b.title, category: b.category, start: b.start_min, end: b.end_min, task_id: b.task_id, habit_id: b.habit_id };
	}
	function nudgeStart(d: number) {
		if (!draft) return;
		const len = draft.end - draft.start;
		draft.start = snap(Math.max(0, Math.min(1440 - len, draft.start + d)));
		draft.end = draft.start + len;
	}
	function nudgeEnd(d: number) {
		if (!draft) return;
		draft.end = snap(Math.max(draft.start + 15, Math.min(1440, draft.end + d)));
	}
	const setLength = (min: number) => draft && (draft.end = Math.min(1440, draft.start + min));

	async function call(body: Record<string, unknown>): Promise<unknown> {
		busy = true;
		error = '';
		try {
			return await api.post('/api/blocks', body);
		} catch (e) {
			error = e instanceof ApiError && e.status < 500 ? e.message : "That didn't save. Try again.";
			return null;
		} finally {
			busy = false;
			await invalidateAll();
		}
	}
	async function save() {
		if (!draft || !draft.title.trim() || busy) return;
		const body = { date, title: draft.title.trim(), category: draft.category, start_min: draft.start, end_min: draft.end, task_id: draft.task_id, habit_id: draft.habit_id };
		const r = await call(draft.id ? { action: 'update', id: draft.id, ...body } : { action: 'create', ...body });
		if (r) draft = null;
	}
	async function remove() {
		if (!draft?.id) return;
		if (await call({ action: 'delete', id: draft.id })) draft = null;
	}
	const tick = (b: Block) => call({ action: 'tick', id: b.id });
	async function push(from: Block | { id: string }, minutes: number) {
		const r = (await call({ action: 'shift', date, id: from.id, minutes })) as { undo: typeof undo } | null;
		if (!r?.undo?.length) return;
		undo = r.undo;
		draft = null;
		clearTimeout(undoTimer);
		undoTimer = setTimeout(() => (undo = null), 6000);
	}
	async function undoPush() {
		const u = undo;
		undo = null;
		if (u) await call({ action: 'restore', undo: u });
	}
</script>

<div class="flex flex-col gap-4">
	<!-- Legend -->
	<ul class="flex flex-wrap gap-x-3 gap-y-1.5 text-xs text-muted" aria-label="Categories">
		{#each CATEGORIES as c (c.id)}
			<li class="flex items-center gap-1.5"><span class="h-2.5 w-2.5 rounded-full" style="background: {c.colour}"></span>{c.label}</li>
		{/each}
	</ul>

	{#if blocks.length}
		<div class="flex items-center gap-3">
			<span class="flex flex-1 gap-1" aria-hidden="true">
				{#each blocks as b (b.id)}<span class="h-1.5 flex-1 rounded-full {b.done ? '' : 'bg-line'}" style={b.done ? `background: ${categoryOf(b.category).colour}` : ''}></span>{/each}
			</span>
			<span class="shrink-0 text-sm text-muted tabular-nums">{done} done</span>
		</div>
	{/if}

	{#if suggestion}
		<div class="flex flex-col gap-2 rounded-card border border-dashed border-line px-4 py-3">
			<span class="text-xs text-muted">Last night you said you'd do this differently</span>
			<span class="serif leading-snug">“{suggestion}”</span>
			<button type="button" class="btn-text -ml-1 self-start" onclick={() => openNew(Math.max(minuteNow, 360), { title: suggestion!.slice(0, 120) })}><Icon name="plus" size={16} />Add a block from this</button>
		</div>
	{/if}

	{#if overran}
		<div class="flex flex-col gap-2 rounded-card bg-well px-4 py-3" role="status">
			<span class="text-sm">Need more time? Move <span class="font-semibold">{overran.title}</span> and everything after it later.</span>
			<span class="flex gap-2">
				{#each [15, 30, 60] as n (n)}<button type="button" class="chip" disabled={busy} onclick={() => push(overran!, n)}>+{n < 60 ? `${n}m` : '1h'}</button>{/each}
			</span>
		</div>
	{/if}

	{#if tray.length && !isPast}
		<div class="flex flex-col gap-2">
			<span class="text-xs text-muted">Put on the clock</span>
			<div class="flex flex-wrap gap-2">
				{#each tray as t (t.task_id ?? t.habit_id)}
					<button type="button" class="chip" onclick={() => openNew(isToday ? Math.max(minuteNow, firstHour * 60) : 9 * 60, { title: t.title, category: t.category, task_id: t.task_id, habit_id: t.habit_id })}
						><Icon name="plus" size={14} />{t.title}</button
					>
				{/each}
			</div>
		</div>
	{/if}

	{#if draft}
		<div class="fixed inset-0 z-40 bg-black/30 backdrop-blur-[2px]" role="presentation" onclick={() => (draft = null)}></div>
		<form
			class="fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[88dvh] max-w-xl flex-col gap-3 overflow-y-auto rounded-t-3xl bg-page px-5 pt-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl md:top-[12dvh] md:bottom-auto md:rounded-3xl"
			aria-label={draft.id ? 'Change block' : 'New block'}
			onsubmit={(e) => {
				e.preventDefault();
				void save();
			}}
		>
			<p class="serif text-lg">{draft.id ? 'Change this block' : 'New block'}</p>
			<input class="field" placeholder="What is it?" aria-label="Block name" bind:value={draft.title} maxlength="120" use:focusIfEmpty />
			{#if draft.habit_id || draft.task_id}<span class="-mt-1 text-xs text-muted">Ticking this also ticks the {draft.habit_id ? 'habit' : 'task'}.</span>{/if}
			<div class="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Category">
				{#each CATEGORIES as c (c.id)}
					<button
						type="button"
						role="radio"
						aria-checked={draft.category === c.id}
						class="chip {draft.category === c.id ? 'ring-2 ring-ink ring-inset' : ''}"
						onclick={() => draft && (draft.category = c.id)}><span class="h-2.5 w-2.5 rounded-full" style="background: {c.colour}"></span>{c.label}</button
					>
				{/each}
			</div>
			<div class="grid gap-3 sm:grid-cols-2">
				<div class="flex flex-col gap-1">
					<span class="label">Starts</span>
					<span class="flex items-center gap-1">
						<button type="button" class="btn-ghost h-11 w-11 shrink-0 px-0" aria-label="15 minutes earlier" onclick={() => nudgeStart(-15)}><Icon name="minus" size={16} /></button>
						<input
							type="time"
							step="900"
							class="field min-w-0 flex-1 px-1 text-center"
							value={toTime(draft.start)}
							aria-label="Start time"
							onchange={(e) => {
								const v = fromTime(e.currentTarget.value);
								if (v !== null && draft) {
									const len = draft.end - draft.start;
									draft.start = Math.min(v, 1425);
									draft.end = Math.min(1440, draft.start + len);
								}
							}}
						/>
						<button type="button" class="btn-ghost h-11 w-11 shrink-0 px-0" aria-label="15 minutes later" onclick={() => nudgeStart(15)}><Icon name="plus" size={16} /></button>
					</span>
				</div>
				<div class="flex flex-col gap-1">
					<span class="label">Ends</span>
					<span class="flex items-center gap-1">
						<button type="button" class="btn-ghost h-11 w-11 shrink-0 px-0" aria-label="End 15 minutes earlier" onclick={() => nudgeEnd(-15)}><Icon name="minus" size={16} /></button>
						<input
							type="time"
							step="900"
							class="field min-w-0 flex-1 px-1 text-center"
							value={draft.end >= 1440 ? '23:59' : toTime(draft.end)}
							aria-label="End time"
							onchange={(e) => {
								const v = fromTime(e.currentTarget.value);
								if (v !== null && draft) draft.end = Math.max(draft.start + 15, v === 1439 ? 1440 : v);
							}}
						/>
						<button type="button" class="btn-ghost h-11 w-11 shrink-0 px-0" aria-label="End 15 minutes later" onclick={() => nudgeEnd(15)}><Icon name="plus" size={16} /></button>
					</span>
				</div>
			</div>
			<div class="flex flex-wrap gap-1.5" aria-label="Length">
				{#each [15, 30, 45, 60, 90, 120] as n (n)}
					<button type="button" class="chip {draft.end - draft.start === n ? 'ring-2 ring-ink ring-inset' : ''}" onclick={() => setLength(n)}>{n < 60 ? `${n}m` : `${n / 60}h`}</button>
				{/each}
			</div>
			{#if draft.id && isToday}
				<div class="flex flex-wrap items-center gap-1.5 text-sm text-muted">
					Push this and the rest:
					{#each [15, 30, 60] as n (n)}<button type="button" class="chip" disabled={busy} onclick={() => draft?.id && push({ id: draft.id }, n)}>+{n < 60 ? `${n}m` : '1h'}</button>{/each}
				</div>
			{/if}
			{#if error}<p class="text-sm text-accent" role="alert">{error}</p>{/if}
			<div class="flex items-center justify-between gap-3">
				{#if draft.id}<button type="button" class="btn-text -ml-1" disabled={busy} onclick={remove}>Delete</button>{:else}<span></span>{/if}
				<span class="flex gap-2">
					<button type="button" class="btn-ghost" onclick={() => (draft = null)}>Cancel</button>
					<button type="submit" class="btn" disabled={busy || !draft.title.trim()}>{draft.id ? 'Save' : 'Add'}</button>
				</span>
			</div>
		</form>
	{/if}

	<!-- The hours -->
	<div class="relative" style="height: {hours.length * HOUR_PX}px">
		{#each hours as h (h)}
			<button
				type="button"
				class="absolute inset-x-0 flex items-start border-t border-line text-left hover:bg-well/50"
				style="top: {top(h * 60)}px; height: {HOUR_PX}px"
				aria-label="Add a block at {clock(h * 60)}"
				onclick={() => openNew(h * 60)}
			>
				<span class="w-12 shrink-0 -translate-y-2 bg-page pr-2 text-right text-[0.6875rem] text-faint tabular-nums">{clock(h * 60)}</span>
			</button>
		{/each}

		{#each events.filter((e) => e.time) as e (e.id)}
			{@const s = Number(e.time!.slice(0, 2)) * 60 + Number(e.time!.slice(3, 5))}
			<div class="pointer-events-none absolute right-1 left-14 overflow-hidden rounded-lg border border-dashed border-faint px-2 py-1 text-xs text-muted" style="top: {top(s) + 1}px; height: {HOUR_PX - 2}px">
				{e.time} · {e.title}
			</div>
		{/each}

		{#each blocks as b (b.id)}
			{@const c = categoryOf(b.category)}
			{@const h = Math.max(22, ((b.end_min - b.start_min) / 60) * HOUR_PX - 2)}
			<div class="absolute right-1 left-14 flex overflow-hidden rounded-lg" style="top: {top(b.start_min) + 1}px; height: {h}px; background: color-mix(in srgb, {c.colour} {b.done ? 14 : 24}%, var(--color-page)); border-left: 3px solid {c.colour}">
				<button type="button" class="flex min-w-0 flex-1 flex-col items-start px-2 py-1 text-left" onclick={() => openEdit(b)}>
					<span class="w-full truncate text-sm leading-tight font-medium {b.done ? 'text-muted line-through' : ''}">{b.title}</span>
					{#if h >= 36}<span class="text-[0.6875rem] text-muted tabular-nums">{clock(b.start_min)}–{clock(b.end_min)}</span>{/if}
				</button>
				<button
					type="button"
					class="flex w-10 shrink-0 items-center justify-center"
					aria-label="{b.done ? 'Not done' : 'Done'}: {b.title}"
					aria-pressed={b.done}
					disabled={busy}
					onclick={() => tick(b)}
				>
					<span class="flex h-5 w-5 items-center justify-center rounded-full border-[1.5px]" style="border-color: {c.colour}; {b.done ? `background: ${c.colour}` : ''}">
						{#if b.done}<Icon name="check" size={12} class="text-page" />{/if}
					</span>
				</button>
			</div>
		{/each}

		{#if isToday && minuteNow >= firstHour * 60}
			<div class="pointer-events-none absolute right-0 left-11 flex items-center" style="top: {top(minuteNow)}px" aria-hidden="true">
				<span class="h-2 w-2 -translate-x-1 rounded-full bg-accent"></span>
				<span class="h-px flex-1 bg-accent"></span>
			</div>
		{/if}
	</div>
</div>

{#if undo}
	<p class="toast" role="status">Moved the rest of your day<button type="button" onclick={undoPush}>Undo</button></p>
{/if}
