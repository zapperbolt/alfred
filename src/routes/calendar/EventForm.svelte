<script lang="ts" module>
	// Add or edit one event. Used inline on the calendar's selected day.
	export type EventDraft = { title: string; date: string; time: string; kind: string; yearly: boolean; person_id: string; details: string };
	export const KINDS = [
		{ id: 'event', label: 'Event' },
		{ id: 'deadline', label: 'Deadline' },
		{ id: 'birthday', label: 'Birthday' },
		{ id: 'anniversary', label: 'Anniversary' },
		{ id: 'trip', label: 'Trip' },
		{ id: 'exam', label: 'Exam' }
	];
</script>

<script lang="ts">
	import { untrack } from 'svelte';
	import DatePicker from '$lib/components/ui/DatePicker.svelte';

	let {
		initial,
		today,
		people,
		submitLabel = 'Add',
		onsave,
		oncancel,
		ondelete
	}: {
		initial: EventDraft;
		today: string;
		people: { id: string; name: string }[];
		submitLabel?: string;
		onsave: (d: EventDraft) => Promise<void> | void;
		oncancel: () => void;
		ondelete?: () => void;
	} = $props();

	// The form keeps its own copy; the caller remounts it to start over.
	const start = untrack(() => ({ ...initial }));
	let title = $state(start.title);
	let date = $state(start.date);
	let time = $state(start.time);
	let kind = $state(start.kind);
	let yearly = $state(start.yearly);
	let person_id = $state(start.person_id);
	let details = $state(start.details);
	let busy = $state(false);

	function pickKind(id: string) {
		kind = id;
		if (id === 'birthday' || id === 'anniversary') yearly = true;
	}
	async function submit() {
		if (!title.trim() || !date || busy) return;
		busy = true;
		try {
			await onsave({ title: title.trim(), date, time, kind, yearly, person_id, details });
		} finally {
			busy = false;
		}
	}
</script>

<form
	class="card flex flex-col gap-4"
	onsubmit={(e) => {
		e.preventDefault();
		void submit();
	}}
>
	<input class="field" bind:value={title} placeholder="What is it?" aria-label="Event title" />
	<div><span class="label">Date</span><DatePicker bind:value={date} {today} /></div>
	<label><span class="label">Time (optional)</span><input class="field" type="time" bind:value={time} /></label>
	<div>
		<span class="label">Kind</span>
		<div class="flex flex-wrap gap-2">
			{#each KINDS as k (k.id)}
				<button type="button" class="chip" aria-pressed={kind === k.id} onclick={() => pickKind(k.id)}>{k.label}</button>
			{/each}
		</div>
	</div>
	<div class="flex flex-wrap gap-2">
		<button type="button" class="chip" aria-pressed={yearly} onclick={() => (yearly = !yearly)}>Every year</button>
	</div>
	{#if people.length}
		<label
			><span class="label">Person (optional)</span>
			<select class="field" bind:value={person_id}>
				<option value="">No one</option>
				{#each people as p (p.id)}<option value={p.id}>{p.name}</option>{/each}
			</select>
		</label>
	{/if}
	<label><span class="label">Details (optional)</span><textarea class="field min-h-24" bind:value={details}></textarea></label>
	<div class="grid grid-cols-2 gap-3">
		<button type="button" class="btn-ghost" onclick={oncancel}>Cancel</button>
		<button class="btn" disabled={!title.trim() || !date || busy}>{submitLabel}</button>
	</div>
	{#if ondelete}
		<button type="button" class="btn-text self-center" onclick={ondelete}>Delete event</button>
	{/if}
</form>
