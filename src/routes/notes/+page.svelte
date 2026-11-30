<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { api } from '$lib/client/api';
	let { data } = $props();

	const TYPES = [
		{ id: '', label: 'All' },
		{ id: 'idea', label: 'Ideas' },
		{ id: 'memory', label: 'Memories' },
		{ id: 'insight', label: 'Insights' },
		{ id: 'note', label: 'Notes' }
	];
	let openId = $state<string | null>(null);
	let title = $state('');
	$effect(() => {
		if (data.open) openId = data.open;
	});
	const tags = (t: string) => {
		try {
			return JSON.parse(t) as string[];
		} catch {
			return [];
		}
	};
	const save = async (id: string, body: Record<string, unknown>) => {
		await api.patch('notes', id, body);
		await invalidateAll();
	};
	async function add() {
		if (!title.trim()) return;
		await api.create('notes', { title, type: data.type || 'note' });
		title = '';
		await invalidateAll();
	}
</script>

<svelte:head><title>Notes · Alfred</title></svelte:head>

<main class="mx-auto max-w-xl px-5 pt-[max(2rem,env(safe-area-inset-top))]">
	<h1 class="text-3xl">Notes</h1>
	<nav class="mt-4 flex gap-1 overflow-x-auto">
		{#each TYPES as t (t.id)}
			<a href={t.id ? `?type=${t.id}` : '?'} class="rounded-full px-3 py-2 text-sm whitespace-nowrap {data.type === t.id ? 'bg-ink text-page' : 'bg-well'}">{t.label}</a>
		{/each}
	</nav>
	{#if data.tag}<p class="mt-3 text-sm text-muted">Tagged “{data.tag}” · <a href="?" class="text-accent">clear</a></p>{/if}

	<form
		class="mt-5 flex gap-2"
		onsubmit={(e) => {
			e.preventDefault();
			void add();
		}}
	>
		<input class="field mt-0 flex-1" bind:value={title} placeholder="Write a note" aria-label="New note" />
		<button class="btn-ghost" disabled={!title.trim()}>Add</button>
	</form>

	<ul class="mt-6 divide-y divide-line">
		{#each data.notes as n (n.id)}
			<li class="py-3">
				<div class="flex items-start gap-3">
					<button
						type="button"
						class="min-h-0 pt-0.5 text-lg {n.pinned ? 'text-accent' : 'text-faint'}"
						aria-pressed={!!n.pinned}
						aria-label={n.pinned ? `Unmark ${n.title} as important` : `Mark ${n.title} as important`}
						onclick={() => save(n.id, { pinned: n.pinned ? 0 : 1 })}>★</button
					>
					<button type="button" class="min-h-0 flex-1 text-left" onclick={() => (openId = openId === n.id ? null : n.id)}>
						<span class="block">{n.title}</span>
						<span class="block text-xs text-muted">{n.type}{tags(n.tags).length ? ` · ${tags(n.tags).join(', ')}` : ''}</span>
					</button>
				</div>
				{#if openId === n.id}
					<div class="mt-3 grid gap-3 pl-8 text-sm">
						<textarea class="field min-h-24" value={n.details} placeholder="More about it" onchange={(e) => save(n.id, { details: e.currentTarget.value })}></textarea>
						<div class="flex flex-wrap gap-2">
							{#each tags(n.tags) as t (t)}<a href="?tag={encodeURIComponent(t)}" class="rounded-full bg-well px-2 py-1 text-xs">{t}</a>{/each}
						</div>
						<div class="flex gap-2">
							<button type="button" class="btn-ghost" onclick={async () => (await api.remove('notes', n.id), invalidateAll())}>Delete</button>
							{#if n.source_capture_id}<a class="btn-ghost" href="/inbox/{n.source_capture_id}">Where it came from</a>{/if}
						</div>
					</div>
				{/if}
			</li>
		{:else}
			<li class="py-8 text-center text-sm text-muted">Ideas and memories Alfred notices land here.</li>
		{/each}
	</ul>
</main>
