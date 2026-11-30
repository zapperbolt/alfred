<script lang="ts">
	// After time away (senate D17): no backlog, no list of misses. One past page and a fresh start.
	import { invalidateAll } from '$app/navigation';
	import { api } from '$lib/client/api';

	let { lastPage, overdueCount }: { lastPage: { id: string; date: string; body: string } | null; overdueCount: number } = $props();
	let undo = $state<unknown[] | null>(null);
	let busy = $state(false);

	async function fresh() {
		busy = true;
		undo = (await api.post<{ undo: unknown[] }>('/api/rituals', { action: 'start-fresh' })).undo;
		busy = false;
		void invalidateAll();
	}
	async function undoFresh() {
		await api.post('/api/rituals', { action: 'undo-fresh', undo });
		undo = null;
		void invalidateAll();
	}
</script>

<section class="card flex flex-col gap-4">
	<h2 class="serif text-2xl">Welcome back.</h2>
	<p class="text-muted">There's nothing to catch up on. Start wherever you are.</p>
	{#if lastPage}
		<a href="/journal/{lastPage.id}" class="block">
			<p class="text-xs text-muted">Last time, you wrote</p>
			<p class="serif mt-1 line-clamp-3 text-lg leading-snug">“{lastPage.body}”</p>
		</a>
	{/if}
	{#if undo}
		<p class="text-sm text-muted">Fresh start. Old dates are cleared. <button type="button" class="btn-text accent" onclick={undoFresh}>Undo</button></p>
	{:else if overdueCount}
		<button type="button" class="btn-ghost self-start" disabled={busy} onclick={fresh}>Start fresh</button>
		<p class="text-xs text-muted">Clears the dates on {overdueCount} old {overdueCount === 1 ? 'task' : 'tasks'}. They stay in your list.</p>
	{/if}
</section>
