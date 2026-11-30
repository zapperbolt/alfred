<script lang="ts">
	// The one daily ritual (senate D14). Everything here is optional and skippable,
	// and a skipped question is never brought up again.
	import { invalidateAll } from '$app/navigation';
	import { api } from '$lib/client/api';
	import { sheet } from '$lib/client/sheet.svelte';

	let {
		prompt,
		intention,
		moodPageId,
		mood
	}: { prompt: string; intention: { body: string; answered: string | null } | null; moodPageId: string | null; mood: number | null } = $props();

	let oneThing = $state<string | null>(null);
	let goodThing = $state('');
	let goodSaved = $state(false);
	let chosenMood = $state<number | null>(null);
	const answered = $derived(oneThing ?? intention?.answered ?? null);
	const shownMood = $derived(chosenMood ?? mood);

	async function answer(a: 'yes' | 'partly' | 'not_today') {
		oneThing = a;
		await api.post('/api/rituals', { action: 'one-thing', answer: a });
	}
	async function saveGood() {
		if (!goodThing.trim()) return;
		await api.post('/api/rituals', { action: 'good-thing', text: goodThing });
		goodSaved = true;
		void invalidateAll();
	}
	async function setMood(m: number) {
		if (!moodPageId) return;
		chosenMood = m;
		await api.post('/api/rituals', { action: 'mood', journal_id: moodPageId, mood: m });
	}
</script>

<section class="space-y-6">
	{#if intention}
		<div>
			<p class="text-sm text-muted">This morning you said:</p>
			<p class="serif mt-1 text-lg">“{intention.body}”</p>
			{#if answered}
				<p class="mt-2 text-sm text-muted">
					{answered === 'yes' ? 'It happened.' : answered === 'partly' ? 'Partly. That counts.' : "Tomorrow's a fresh page."}
				</p>
			{:else}
				<p class="mt-3 text-sm">Did it happen?</p>
				<div class="mt-2 flex flex-wrap gap-2">
					<button type="button" class="btn-ghost" onclick={() => answer('yes')}>Yes</button>
					<button type="button" class="btn-ghost" onclick={() => answer('partly')}>Partly</button>
					<button type="button" class="btn-ghost" onclick={() => answer('not_today')}>Not today</button>
				</div>
			{/if}
		</div>
	{/if}

	<button type="button" class="group w-full text-left" onclick={() => sheet.show('record', prompt)}>
		<p class="serif text-2xl leading-snug md:text-3xl">{prompt}</p>
		<p class="mt-2 text-sm text-muted group-hover:text-accent">Tap to answer, out loud or in writing</p>
	</button>

	<details class="text-sm">
		<summary class="cursor-pointer text-muted">A little more, if you like</summary>
		<div class="mt-3 space-y-4">
			{#if goodSaved}
				<p class="text-muted">Kept.</p>
			{:else}
				<form
					class="flex gap-2"
					onsubmit={(e) => {
						e.preventDefault();
						void saveGood();
					}}
				>
					<input class="field mt-0 flex-1" bind:value={goodThing} placeholder="One good thing from today" aria-label="One good thing from today" />
					<button class="btn-ghost" disabled={!goodThing.trim()}>Keep</button>
				</form>
			{/if}
			{#if moodPageId}
				<div>
					<p class="text-muted">How did today feel?</p>
					<div class="mt-2 flex gap-2" role="radiogroup" aria-label="How today felt, 1 to 5">
						{#each [1, 2, 3, 4, 5] as m (m)}
							<button
								type="button"
								role="radio"
								aria-checked={shownMood === m}
								class="h-11 w-11 rounded-full border {shownMood === m ? 'border-accent bg-accent-soft' : 'border-line'}"
								onclick={() => setMood(m)}>{m}</button
							>
						{/each}
					</div>
				</div>
			{/if}
		</div>
	</details>
</section>
