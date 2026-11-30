<script lang="ts">
	// "Alfred noticed" (senate D8): at most three one-tap chips. Nothing files on its
	// own; tapping a chip chooses it, and the chosen ones are saved together.
	import { api, ApiError, type Capture, type ProposedItem } from '$lib/client/api';

	let { capture, onchange }: { capture: Capture; onchange: (c: Capture) => void } = $props();

	const KIND: Record<string, string> = { task: 'to do', goal: 'goal', habit: 'new habit', habit_checkin: 'done today', idea: 'idea', memory: 'to remember', note: 'note' };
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
		return new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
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
		class="space-y-2"
		onsubmit={(e) => {
			e.preventDefault();
			if (answer.trim()) run(api.action(capture.id, 'answer', { answer }));
		}}
	>
		<p class="text-sm"><span class="text-muted">Alfred asks:</span> {capture.question}</p>
		<div class="flex gap-2">
			<input class="field mt-0 flex-1" bind:value={answer} placeholder="Your answer" aria-label="Your answer" />
			<button class="btn-ghost" disabled={busy}>Reply</button>
		</div>
		<button type="button" class="min-h-0 text-xs text-muted" onclick={() => run(api.action(capture.id, 'keep'))}>Just keep the page</button>
	</form>
{:else if capture.status === 'review'}
	<section class="space-y-2" aria-label="Alfred noticed">
		<p class="text-xs font-medium tracking-wide text-muted uppercase">Alfred noticed</p>
		<ul class="flex flex-wrap gap-2">
			{#each items as it, i (i)}
				<li class="flex items-center gap-1">
					<button
						type="button"
						class="rounded-full border px-3 py-2 text-left text-sm transition {chosen[i] ? 'border-accent bg-accent-soft' : 'border-line bg-card'}"
						aria-pressed={!!chosen[i]}
						onclick={() => (chosen[i] = !chosen[i])}
					>
						<span class="mr-1">{chosen[i] ? '✓' : '+'}</span>{it.title}
						<span class="text-muted"> · {KIND[it.kind]}{it.due_date ? ` · ${when(it.due_date)}` : ''}</span>
						{#if it.duplicate_of_id}<span class="block text-xs text-muted">Looks like something you already have</span>{/if}
					</button>
					{#if it.kind === 'task' && chosen[i]}
						<button
							type="button"
							class="rounded-full px-2 text-xs {held[i] ? 'text-accent' : 'text-muted'}"
							aria-pressed={!!held[i]}
							title="Alfred will ask you once whether it happened"
							onclick={() => (held[i] = !held[i])}>{held[i] ? 'Holding you to it' : 'Hold me to this'}</button
						>
					{/if}
				</li>
			{/each}
		</ul>
		{#if more}<p class="text-xs text-muted">+{more} more in the Inbox</p>{/if}
		<div class="flex gap-2 pt-1">
			<button type="button" class="btn-ghost" disabled={busy} onclick={save}>{anyChosen ? 'Save chosen' : 'Nothing to save'}</button>
		</div>
	</section>
{:else if capture.status === 'failed'}
	<p class="text-sm text-muted">
		{capture.error ?? 'Alfred could not read this one.'} Your words are saved.
		<button type="button" class="min-h-0 text-accent" disabled={busy} onclick={() => run(api.action(capture.id, 'retry'))}>Try again</button>
	</p>
{:else if capture.status === 'waiting'}
	<p class="text-sm text-muted">Saved. Alfred will look at this tomorrow, when its AI allowance resets.</p>
{/if}
{#if message}<p class="text-sm text-accent" role="alert">{message}</p>{/if}
