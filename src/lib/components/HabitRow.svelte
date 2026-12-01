<script lang="ts">
	// One habit, the same everywhere it appears (Today and Habits): a tick, the
	// name, and this week Monday to Sunday with the day letters, so a tick always
	// lands under the day it belongs to. Days before the habit existed and days
	// still to come are never drawn as misses.
	import type { ListedHabit } from '$lib/server/records/habits';
	import Check from './ui/Check.svelte';
	import Icon from './ui/Icon.svelte';

	let {
		h,
		today,
		meta = '',
		busy = false,
		ontick,
		onlog
	}: { h: ListedHabit; today: string; meta?: string; busy?: boolean; ontick: (min: boolean) => void; onlog: (input: HTMLInputElement) => void } = $props();

	const LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
	const began = $derived(h.created_at.slice(0, 10));
	const weekday = (d: string) => new Date(`${d}T12:00:00Z`).getUTCDay();
	const off = $derived(h.schedule === 'days' && !h.dueToday && !h.doneToday);
	const fmt = (n: number) => n.toLocaleString('en-GB', { maximumFractionDigits: 2 });
	const doneCount = $derived(h.week.days.filter((d) => d.done).length);
	const line = $derived(
		[meta, h.schedule === 'weekly' ? `${Math.min(h.week.done, h.week.target)} of ${h.week.target} this week` : '', h.consistency !== null ? `${h.consistency}% lately` : '']
			.filter(Boolean)
			.join(' · ')
	);
</script>

<li>
	<div class="row {off ? 'opacity-55' : ''}">
		{#if h.unit}
			<span class="-m-2.5 flex h-11 w-11 shrink-0 items-center justify-center" aria-hidden="true">
				<span class="flex h-[22px] w-[22px] items-center justify-center rounded-full border-[1.5px] {h.doneToday ? 'border-accent bg-accent text-page' : 'border-faint'}">
					{#if h.doneToday}<Icon name="check" size={14} />{/if}
				</span>
			</span>
		{:else}
			<Check checked={h.doneToday} label="Done today: {h.name}" onclick={() => !busy && ontick(false)} />
		{/if}
		<a href="/habits/{h.id}" class="flex min-h-11 min-w-0 flex-1 flex-col justify-center">
			<span class="truncate leading-snug {h.doneToday ? 'text-muted' : ''}">{h.name}</span>
			{#if line || h.backOnIt}
				<span class="truncate text-xs text-muted">
					{line}{#if h.backOnIt}<span class="text-accent">{line ? ' · ' : ''}Back on it</span>{/if}
				</span>
			{/if}
		</a>
		<span class="grid shrink-0 grid-cols-7 gap-x-1 gap-y-0.5" role="img" aria-label="This week: {doneCount} of 7 days done">
			{#each h.week.days as d, i (d.date)}
				<span class="w-2.5 text-center text-[0.625rem] leading-none {d.date === today ? 'font-semibold text-ink' : 'text-faint'}">{LETTERS[i]}</span>
			{/each}
			{#each h.week.days as d (d.date)}
				{@const resting = d.date > today || d.date < began || (h.schedule === 'days' && !h.days.includes(weekday(d.date)) && !d.done)}
				<span class="flex h-2.5 w-2.5 items-center justify-center" title={d.date}>
					{#if d.done && d.minimum}
						<span class="h-2.5 w-2.5 rounded-full border-[1.5px] border-accent" style="background: linear-gradient(to top, var(--color-accent) 50%, transparent 50%)"></span>
					{:else if d.done}
						<span class="h-2.5 w-2.5 rounded-full bg-accent"></span>
					{:else if d.date === today}
						<span class="h-2.5 w-2.5 rounded-full border-[1.5px] border-accent"></span>
					{:else if resting}
						<span class="h-1 w-1 rounded-full bg-line"></span>
					{:else}
						<span class="h-2.5 w-2.5 rounded-full bg-line"></span>
					{/if}
				</span>
			{/each}
		</span>
	</div>
	{#if h.unit && !off}
		<div class="-mt-1 pb-3 pl-9">
			<label class="flex h-10 w-fit max-w-full items-center gap-1.5 rounded-xl border border-line bg-card pr-3 pl-1 focus-within:outline-2 focus-within:outline-accent">
				<input
					type="text"
					inputmode="decimal"
					class="h-full w-14 bg-transparent text-center text-base tabular-nums outline-none"
					value={h.valueToday ?? ''}
					placeholder="–"
					aria-label="{h.name} today, in {h.unit}"
					onchange={(e) => onlog(e.currentTarget)}
				/>
				<span class="truncate text-sm whitespace-nowrap text-muted">{h.target_value !== null ? `of ${fmt(h.target_value)} ` : ''}{h.unit} today</span>
			</label>
		</div>
	{/if}
	{#if h.minimum && !h.doneToday && !off}
		<div class="-mt-1 pb-3 pl-9">
			<button type="button" class="chip max-w-full" disabled={busy} onclick={() => ontick(true)}><span class="truncate">Did the small version: {h.minimum}</span></button>
		</div>
	{/if}
</li>
