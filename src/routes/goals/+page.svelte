<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { api } from '$lib/client/api';
	let { data } = $props();
	let title = $state('');
	const active = $derived(data.goals.filter((g) => g.status === 'active'));
	const others = $derived(data.goals.filter((g) => g.status !== 'active'));
	async function add() {
		if (!title.trim()) return;
		await api.create('goals', { title });
		title = '';
		await invalidateAll();
	}
</script>

<svelte:head><title>Goals · Alfred</title></svelte:head>

<main class="mx-auto max-w-xl px-5 pt-[max(2rem,env(safe-area-inset-top))]">
	<h1 class="text-3xl">Goals</h1>
	<ul class="mt-6 space-y-5">
		{#each active as g (g.id)}
			<li>
				<a href="/goals/{g.id}" class="block">
					<span class="flex items-baseline justify-between"><span class="font-medium">{g.title}</span>{#if g.target_date}<span class="text-xs text-muted">by {g.target_date}</span>{/if}</span>
					<span class="mt-2 block h-1.5 overflow-hidden rounded-full bg-well"><span class="block h-full rounded-full bg-accent" style="width: {Math.round(g.progress * 100)}%"></span></span>
				</a>
			</li>
		{:else}
			<li class="text-sm text-muted">No goals yet. Say what you're working towards, and Alfred will notice.</li>
		{/each}
	</ul>
	<form
		class="mt-8 flex gap-2"
		onsubmit={(e) => {
			e.preventDefault();
			void add();
		}}
	>
		<input class="field mt-0 flex-1" bind:value={title} placeholder="Add a goal" aria-label="New goal" />
		<button class="btn-ghost" disabled={!title.trim()}>Add</button>
	</form>
	{#if others.length}
		<details class="mt-6 text-sm text-muted">
			<summary>Paused, done and let go</summary>
			<ul class="mt-2 space-y-1">{#each others as g (g.id)}<li><a href="/goals/{g.id}">{g.title}</a> · {g.status}</li>{/each}</ul>
		</details>
	{/if}
</main>
