<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { api } from '$lib/client/api';
	import EmptyState from '$lib/components/ui/EmptyState.svelte';
	import Icon from '$lib/components/ui/Icon.svelte';
	import PageHeader from '$lib/components/ui/PageHeader.svelte';
	import Section from '$lib/components/ui/Section.svelte';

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

<main class="page">
	<PageHeader title="Goals" subtitle="What you're working towards." back={{ href: '/more', label: 'More' }} />

	{#if active.length}
		<ul class="flex flex-col gap-3">
			{#each active as g (g.id)}
				<li>
					<a href="/goals/{g.id}" class="card flex flex-col gap-3">
						<span class="flex items-center justify-between gap-3">
							<span class="font-semibold">{g.title}</span>
							<span class="text-sm text-muted tabular-nums">{Math.round(g.progress * 100)}%</span>
						</span>
						<span class="block h-1.5 overflow-hidden rounded-full bg-well"><span class="block h-full rounded-full bg-accent" style="width: {Math.round(g.progress * 100)}%"></span></span>
					</a>
				</li>
			{/each}
		</ul>
	{:else}
		<EmptyState text="No goals yet. Say what you're working towards, and Alfred will notice." />
	{/if}

	<form
		class="flex gap-2"
		onsubmit={(e) => {
			e.preventDefault();
			void add();
		}}
	>
		<input class="field flex-1" bind:value={title} placeholder="Add a goal" aria-label="New goal" />
		<button class="btn-ghost w-12 px-0" disabled={!title.trim()} aria-label="Add goal"><Icon name="plus" /></button>
	</form>

	{#if others.length}
		<Section title="Paused, done and let go">
			<ul class="rows">{#each others as g (g.id)}<li><a href="/goals/{g.id}" class="row justify-between"><span>{g.title}</span><span class="text-xs text-muted">{g.status === 'dropped' ? 'let go' : g.status}</span></a></li>{/each}</ul>
		</Section>
	{/if}
</main>
