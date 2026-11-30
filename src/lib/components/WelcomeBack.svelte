<script lang="ts">
	// After time away (senate D17): no backlog, no list of misses. One past page and a fresh start.
	import { invalidateAll } from '$app/navigation';
	import { api, ApiError } from '$lib/client/api';

	let { lastPage, overdueCount }: { lastPage: { id: string; date: string; body: string } | null; overdueCount: number } = $props();
	let undo = $state<unknown[] | null>(null);
	let busy = $state(false);
	let note = $state('');

	async function run(fn: () => Promise<void>) {
		if (busy) return;
		busy = true;
		note = '';
		try {
			await fn();
			void invalidateAll();
		} catch (e) {
			note = e instanceof ApiError ? e.message : "Couldn't do that just now. Try again in a moment.";
		} finally {
			busy = false;
		}
	}
	const fresh = () =>
		run(async () => {
			undo = (await api.post<{ undo: unknown[] }>('/api/rituals', { action: 'start-fresh' })).undo;
		});
	const undoFresh = () =>
		run(async () => {
			await api.post('/api/rituals', { action: 'undo-fresh', undo });
			undo = null;
		});
</script>

<section class="card flex flex-col gap-4">
	<h2 class="text-xl">Welcome back.</h2>
	<p class="-mt-2 text-muted">There's nothing to catch up on. Start wherever you are.</p>
	{#if lastPage}
		<a href="/journal/{lastPage.id}" class="flex flex-col gap-1">
			<span class="text-xs text-muted">Last time, you wrote</span>
			<span class="serif line-clamp-3 text-lg leading-snug">“{lastPage.body}”</span>
		</a>
	{/if}
	{#if undo}
		<p class="flex flex-wrap items-center gap-x-2 text-sm text-muted">
			Fresh start. Old dates are cleared.
			<button type="button" class="btn-text accent" disabled={busy} onclick={undoFresh}>Undo</button>
		</p>
	{:else if overdueCount}
		<div class="flex flex-col gap-2">
			<button type="button" class="btn-ghost self-start" disabled={busy} onclick={fresh}>Start fresh</button>
			<p class="text-xs text-muted">Clears the dates on {overdueCount} old {overdueCount === 1 ? 'task' : 'tasks'}. They stay in your list.</p>
		</div>
	{/if}
	{#if note}<p class="text-sm text-accent" role="alert">{note}</p>{/if}
</section>
