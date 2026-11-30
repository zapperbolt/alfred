<script lang="ts">
	// "Alfred noticed" (senate D8): at most three one-tap chips. Nothing files on its
	// own; tapping a chip chooses it, and the chosen ones are saved together.
	import { api, ApiError, type Capture, type ProposedItem } from '$lib/client/api';
	import Icon from './ui/Icon.svelte';

	let { capture, onchange }: { capture: Capture; onchange: (c: Capture) => void } = $props();

	const KIND: Record<string, string> = {
		task: 'to do',
		goal: 'goal',
		habit: 'new habit',
		habit_checkin: 'done today',
		event: 'on the calendar',
		person_note: 'to remember about',
		idea: 'idea',
		memory: 'to remember',
		note: 'note'
	};
	function detail(it: ProposedItem): string {
		const bits = [it.kind === 'person_note' && it.person ? `${KIND[it.kind]} ${it.person}` : KIND[it.kind]];
		if (it.due_date) bits.push(when(it.due_date) + (it.time ? ` ${it.time}` : ''));
		if (it.kind === 'habit' && it.frequency) bits.push(it.frequency);
		if (it.kind === 'event' && it.person) bits.push(`with ${it.person}`);
		if (it.amount !== null && it.amount !== undefined) bits.push(`${it.amount}${it.unit ? ` ${it.unit}` : ''}`);
		if (it.duplicate_of_id) bits.push('looks like something you already have');
		return bits.join(' · ');
	}
	const items = $derived((capture.proposal?.items ?? []).slice(0, 3));
	const more = $derived(Math.max(0, (capture.proposal?.items.length ?? 0) - 3));

	let chosen = $state<Record<number, boolean>>({});
	let held = $state<Record<number, boolean>>({});
	let answer = $state('');
	let busy = $state(false);
	let message = $state('');
	const anyChosen = $derived(Object.values(chosen).some(Boolean));

	function when(d: string | null) {
		if (!d) return '';
		return new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
	}

	async function run(p: Promise<{ capture: Capture }>) {
		busy = true;
		message = '';
		try {
			onchange((await p).capture);
		} catch (e) {
			message = e instanceof ApiError ? e.message : 'Could not save. Try again.';
		} finally {
			busy = false;
		}
	}

	/** True when chips are chosen but not saved yet (the sheet saves them on close). */
	export function pending() {
		return capture.status === 'review' && anyChosen && !busy;
	}

	export function save() {
		const list: ProposedItem[] = (capture.proposal?.items ?? []).map((it, i) => ({ ...it, include: !!chosen[i], hold: !!held[i] }));
		return run(anyChosen ? api.action(capture.id, 'file', { items: list }) : api.action(capture.id, 'keep'));
	}
</script>

{#if capture.status === 'question'}
	<form
		class="flex flex-col gap-3"
		onsubmit={(e) => {
			e.preventDefault();
			if (answer.trim() && !busy) run(api.action(capture.id, 'answer', { answer }));
		}}
	>
		<p class="eyebrow">Alfred asks</p>
		<p class="leading-snug">{capture.question}</p>
		<div class="flex gap-2">
			<input class="field flex-1" bind:value={answer} placeholder="Your answer" aria-label="Your answer" />
			<button class="btn-ghost" disabled={busy || !answer.trim()}>Reply</button>
		</div>
		<button type="button" class="btn-text -ml-1 self-start" disabled={busy} onclick={() => run(api.action(capture.id, 'keep'))}>Just keep the page</button>
	</form>
{:else if capture.status === 'review'}
	<section class="flex flex-col gap-3" aria-label="Alfred noticed">
		<p class="eyebrow">Alfred noticed · tap what to keep</p>
		<ul class="flex flex-col gap-2">
			{#each items as it, i (i)}
				<li class="flex flex-col gap-1">
					<button
						type="button"
						class="flex min-h-12 w-full items-center gap-3 rounded-2xl border px-4 py-2.5 text-left transition-colors {chosen[i] ? 'border-accent bg-accent-soft' : 'border-line bg-card'}"
						aria-pressed={!!chosen[i]}
						onclick={() => (chosen[i] = !chosen[i])}
					>
						<span class="flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full border-[1.5px] {chosen[i] ? 'border-accent bg-accent text-page' : 'border-faint'}">
							{#if chosen[i]}<Icon name="check" size={14} />{/if}
						</span>
						<span class="flex min-w-0 flex-1 flex-col">
							<span class="leading-snug break-words">{it.title}</span>
							<span class="text-xs text-muted">{detail(it)}</span>
						</span>
					</button>
					{#if it.kind === 'task' && chosen[i]}
						<button type="button" class="btn-text self-end {held[i] ? 'accent' : ''}" aria-pressed={!!held[i]} onclick={() => (held[i] = !held[i])}>
							{held[i] ? 'Holding you to it ✓' : 'Hold me to this'}
						</button>
					{/if}
				</li>
			{/each}
		</ul>
		{#if more}<p class="text-xs text-muted">+{more} more in the Inbox</p>{/if}
		{#if anyChosen}<button type="button" class="btn w-full" disabled={busy} onclick={() => save()}>Save chosen</button>{/if}
	</section>
{:else if capture.status === 'failed'}
	<p class="flex flex-wrap items-center gap-x-2 text-sm text-muted">
		<span>{capture.error ?? 'Alfred could not read this one.'} Your words are saved.</span>
		<button type="button" class="btn-text accent" disabled={busy} onclick={() => run(api.action(capture.id, 'retry'))}>Try again</button>
	</p>
{:else if capture.status === 'waiting'}
	<p class="text-sm text-muted">Saved. Alfred will look at this tomorrow, when its AI allowance resets.</p>
{/if}
{#if message}<p class="text-sm text-accent" role="alert">{message}</p>{/if}
