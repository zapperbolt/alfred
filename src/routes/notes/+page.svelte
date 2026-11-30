<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { api } from '$lib/client/api';
	import EmptyState from '$lib/components/ui/EmptyState.svelte';
	import Icon from '$lib/components/ui/Icon.svelte';
	import PageHeader from '$lib/components/ui/PageHeader.svelte';
	import Segmented from '$lib/components/ui/Segmented.svelte';
	let { data } = $props();

	const TYPES = [
		{ id: '', label: 'All', href: '?' },
		{ id: 'idea', label: 'Ideas', href: '?type=idea' },
		{ id: 'memory', label: 'Memories', href: '?type=memory' },
		{ id: 'note', label: 'Notes', href: '?type=note' }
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

<main class="page">
	<PageHeader title="Notes" subtitle="Ideas, memories and what's important." back={{ href: '/more', label: 'More' }} />
	<Segmented label="Which notes" options={TYPES} value={data.type} />
	{#if data.tag}<p class="text-sm text-muted">Tagged “{data.tag}” · <a href="?" class="btn-text accent">clear</a></p>{/if}

	<form
		class="flex gap-2"
		onsubmit={(e) => {
			e.preventDefault();
			void add();
		}}
	>
		<input class="field flex-1" bind:value={title} placeholder="Write a note" aria-label="New note" />
		<button class="btn-ghost w-12 px-0" disabled={!title.trim()} aria-label="Add note"><Icon name="plus" /></button>
	</form>

	{#if data.notes.length}
		<ul class="rows">
			{#each data.notes as n (n.id)}
				<li class="py-1">
					<div class="row">
						<button
							type="button"
							class="-m-2.5 flex h-11 w-11 shrink-0 items-center justify-center {n.pinned ? 'text-accent' : 'text-faint'}"
							aria-pressed={!!n.pinned}
							aria-label={n.pinned ? `Unmark ${n.title} as important` : `Mark ${n.title} as important`}
							onclick={() => save(n.id, { pinned: n.pinned ? 0 : 1 })}><Icon name="star" size={20} /></button
						>
						<button type="button" class="flex min-h-11 flex-1 flex-col justify-center text-left" onclick={() => (openId = openId === n.id ? null : n.id)}>
							<span class="leading-snug">{n.title}</span>
							<span class="text-xs text-muted capitalize">{n.type}{tags(n.tags).length ? ` · ${tags(n.tags).join(', ')}` : ''}</span>
						</button>
					</div>
					{#if openId === n.id}
						<div class="flex flex-col gap-3 pb-4 pl-9">
							<textarea class="field min-h-24" value={n.details} placeholder="More about it" onchange={(e) => save(n.id, { details: e.currentTarget.value })}></textarea>
							<div class="flex flex-wrap gap-2">
								{#each tags(n.tags) as t (t)}<a href="?tag={encodeURIComponent(t)}" class="chip">#{t}</a>{/each}
								{#if n.source_capture_id}<a class="chip" href="/inbox/{n.source_capture_id}">Where it came from</a>{/if}
								<button type="button" class="chip" onclick={async () => (await api.remove('notes', n.id), invalidateAll())}>Delete</button>
							</div>
						</div>
					{/if}
				</li>
			{/each}
		</ul>
	{:else}
		<EmptyState text="Ideas and memories Alfred notices land here." />
	{/if}
</main>
