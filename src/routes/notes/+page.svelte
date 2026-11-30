<script lang="ts">
	import { goto, invalidateAll } from '$app/navigation';
	import { api, ApiError } from '$lib/client/api';
	import { shortDate } from '$lib/dates';
	import type { Note, NoteType } from '$lib/server/records/notes';
	import EmptyState from '$lib/components/ui/EmptyState.svelte';
	import Icon from '$lib/components/ui/Icon.svelte';
	import PageHeader from '$lib/components/ui/PageHeader.svelte';
	let { data } = $props();

	const FILTERS: { id: string; label: string }[] = [
		{ id: '', label: 'All' },
		{ id: 'idea', label: 'Ideas' },
		{ id: 'memory', label: 'Memories' },
		{ id: 'note', label: 'Notes' },
		{ id: 'decision', label: 'Decisions' },
		{ id: 'bucket', label: 'Bucket list' },
		{ id: 'learning', label: 'Learning' },
		{ id: 'link', label: 'Links' }
	];
	// The kinds you can pick when adding by hand (insights come from Alfred).
	const KINDS: { id: NoteType; label: string }[] = [
		{ id: 'note', label: 'Note' },
		{ id: 'idea', label: 'Idea' },
		{ id: 'memory', label: 'Memory' },
		{ id: 'decision', label: 'Decision' },
		{ id: 'bucket', label: 'Bucket list' },
		{ id: 'learning', label: 'Learning' },
		{ id: 'link', label: 'Link' }
	];
	const KIND_WORD: Record<string, string> = {
		idea: 'Idea',
		memory: 'Memory',
		insight: 'Insight',
		note: 'Note',
		decision: 'Decision',
		bucket: 'Bucket list',
		learning: 'Learning',
		link: 'Link'
	};
	const STATUSES = [
		{ id: 'want', label: 'Want' },
		{ id: 'doing', label: 'Doing' },
		{ id: 'done', label: 'Done' }
	] as const;
	const STATUS_WORD: Record<string, string> = { want: 'Want to', doing: 'Doing', done: 'Done' };
	const hasStatus = (t: string) => t === 'bucket' || t === 'learning';

	let openId = $state<string | null>(null);
	let error = $state('');
	let title = $state('');
	let kind = $state<NoteType>('note');
	let url = $state('');
	let why = $state('');
	let revisit = $state('');
	let status = $state<'want' | 'doing' | 'done'>('want');

	// Follow the URL only when it changes, not on every refresh after a save.
	const openParam = $derived(data.open);
	const typeParam = $derived(data.type);
	$effect(() => {
		if (openParam) openId = openParam;
	});
	// Adding from a filtered list adds that kind.
	$effect(() => {
		const t = typeParam as NoteType;
		kind = KINDS.some((k) => k.id === t) ? t : 'note';
	});
	let busy = $state(false);

	const tags = (t: string) => {
		try {
			return JSON.parse(t) as string[];
		} catch {
			return [];
		}
	};
	const host = (u: string | null) => {
		if (!u) return '';
		try {
			return new URL(u).hostname.replace(/^www\./, '');
		} catch {
			return u;
		}
	};
	function meta(n: Note): string {
		const bits: string[] = [];
		if (n.type === 'link') bits.push(host(n.url) || 'Link');
		else if (hasStatus(n.type)) bits.push(`${KIND_WORD[n.type]} · ${STATUS_WORD[n.status ?? 'want']}`);
		else if (n.type === 'decision') {
			bits.push('Decision');
			if (n.outcome) bits.push('looked back');
			else if (n.revisit_date) bits.push(n.revisit_date <= data.today ? 'time to look back' : `look back ${shortDate(n.revisit_date)}`);
		} else bits.push(KIND_WORD[n.type] ?? 'Note');
		const t = tags(n.tags);
		if (t.length) bits.push(t.join(', '));
		return bits.join(' · ');
	}

	function go(params: Record<string, string>) {
		const u = new URLSearchParams({ type: data.type, tag: data.tag, ...params });
		for (const [k, v] of [...u]) if (!v) u.delete(k);
		void goto(`?${u}`, { keepFocus: true, noScroll: true });
	}

	async function act(p: Promise<unknown>): Promise<boolean> {
		error = '';
		let ok = true;
		try {
			await p;
		} catch (e) {
			error = e instanceof ApiError ? e.message : 'That did not save.';
			ok = false;
		}
		await invalidateAll();
		return ok;
	}
	const save = (id: string, body: Record<string, unknown>) => act(api.patch('notes', id, body));

	async function add() {
		if (!title.trim() || busy) return;
		busy = true;
		const body: Record<string, unknown> = { title, type: kind };
		if (kind === 'link' && url.trim()) body.url = url.trim();
		if (kind === 'decision') {
			if (why.trim()) body.details = why;
			if (revisit) body.revisit_date = revisit;
		}
		if (hasStatus(kind)) body.status = status;
		if (await act(api.create('notes', body))) {
			title = url = why = revisit = '';
			status = 'want';
		}
		busy = false;
	}
	function remove(n: Note) {
		if (confirm(`Delete “${n.title}”?`)) void act(api.remove('notes', n.id));
	}
</script>

<svelte:head><title>Notes · Alfred</title></svelte:head>

<main class="page">
	<PageHeader title="Notes" subtitle="Ideas, memories, decisions and things to come back to." back={{ href: '/more', label: 'More' }} />
	<div class="flex flex-col gap-3">
		<div class="no-scrollbar -mx-5 flex gap-2 overflow-x-auto px-5">
			{#each FILTERS as f (f.id)}
				<button type="button" class="chip" aria-pressed={data.type === f.id} onclick={() => go({ type: f.id })}>{f.label}</button>
			{/each}
		</div>
		{#if data.tag}
			<div class="flex items-center gap-2 text-sm text-muted">
				<span>Tagged</span>
				<button type="button" class="chip on max-w-full text-ink" aria-label="Clear the tag {data.tag}" onclick={() => go({ tag: '' })}>
					<span class="truncate">#{data.tag}</span><Icon name="x" size={14} class="shrink-0" />
				</button>
			</div>
		{/if}
	</div>

	<form
		class="flex flex-col gap-3"
		onsubmit={(e) => {
			e.preventDefault();
			void add();
		}}
	>
		<div class="flex gap-2">
			<input class="field flex-1" bind:value={title} placeholder={kind === 'link' ? 'What is it?' : kind === 'decision' ? 'What did you decide?' : 'Write a note'} aria-label="New note" />
			<button class="btn-ghost w-12 shrink-0 px-0!" disabled={!title.trim() || busy} aria-label="Add note"><Icon name="plus" /></button>
		</div>
		{#if title.trim()}
			<div class="card flex flex-col gap-4">
				<div>
					<span class="label">Kind</span>
					<div class="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1">
						{#each KINDS as k (k.id)}
							<button type="button" class="chip" aria-pressed={kind === k.id} onclick={() => (kind = k.id)}>{k.label}</button>
						{/each}
					</div>
				</div>
				{#if kind === 'link'}
					<label><span class="label">Web address</span><input class="field" type="url" inputmode="url" bind:value={url} placeholder="https://" /></label>
				{:else if kind === 'decision'}
					<label><span class="label">Why I'm choosing this</span><textarea class="field" bind:value={why}></textarea></label>
					<label><span class="label">Look back on</span><input class="field" type="date" bind:value={revisit} min={data.today} /></label>
				{:else if hasStatus(kind)}
					<div>
						<span class="label">Where it stands</span>
						<div class="flex flex-wrap gap-2">
							{#each STATUSES as s (s.id)}
								<button type="button" class="chip" aria-pressed={status === s.id} onclick={() => (status = s.id)}>{s.label}</button>
							{/each}
						</div>
					</div>
				{/if}
				<button class="btn" disabled={busy}>Add {KINDS.find((k) => k.id === kind)?.label.toLowerCase()}</button>
			</div>
		{/if}
	</form>
	{#if error}<p class="text-sm text-accent" role="alert">{error}</p>{/if}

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
						<button
							type="button"
							class="flex min-h-11 min-w-0 flex-1 flex-col justify-center text-left"
							aria-expanded={openId === n.id}
							onclick={() => (openId = openId === n.id ? null : n.id)}
						>
							<span class="leading-snug break-words {hasStatus(n.type) && n.status === 'done' ? 'text-muted' : ''}">{n.title}</span>
							<span class="truncate text-xs text-muted">{meta(n)}</span>
						</button>
						{#if n.type === 'link' && n.url}
							<a href={n.url} target="_blank" rel="noopener noreferrer" class="-mr-2.5 flex h-11 w-11 shrink-0 items-center justify-center text-muted hover:text-ink" aria-label="Open {host(n.url)}"><Icon name="right" size={18} /></a>
						{/if}
					</div>
					{#if openId === n.id}
						<div class="flex flex-col gap-4 pb-4 pl-9">
							<label><span class="label">Title</span><input class="field" value={n.title} onchange={(e) => save(n.id, { title: e.currentTarget.value })} /></label>
							{#if n.type === 'link'}
								<label><span class="label">Web address</span><input class="field" type="url" inputmode="url" value={n.url ?? ''} placeholder="https://" onchange={(e) => save(n.id, { url: e.currentTarget.value.trim() })} /></label>
								{#if n.url}<a href={n.url} target="_blank" rel="noopener noreferrer" class="btn-text accent -mt-2 self-start">Open {host(n.url)} ↗</a>{/if}
							{/if}
							{#if hasStatus(n.type)}
								<div>
									<span class="label">Where it stands</span>
									<div class="flex flex-wrap gap-2">
										{#each STATUSES as s (s.id)}
											<button type="button" class="chip" aria-pressed={(n.status ?? 'want') === s.id} onclick={() => save(n.id, { status: s.id })}>{s.label}</button>
										{/each}
									</div>
								</div>
							{/if}
							<label>
								<span class="label">{n.type === 'decision' ? "Why I'm choosing this" : 'More about it'}</span>
								<textarea class="field" value={n.details} onchange={(e) => save(n.id, { details: e.currentTarget.value })}></textarea>
							</label>
							{#if n.type === 'decision'}
								<label><span class="label">Look back on</span><input class="field" type="date" value={n.revisit_date ?? ''} onchange={(e) => save(n.id, { revisit_date: e.currentTarget.value })} /></label>
								{#if n.outcome || !n.revisit_date || n.revisit_date <= data.today}
									<label
										><span class="label">How it turned out</span>
										<textarea class="field" value={n.outcome ?? ''} onchange={(e) => save(n.id, { outcome: e.currentTarget.value })}></textarea>
									</label>
								{/if}
							{/if}
							<div class="flex flex-wrap gap-2">
								{#each tags(n.tags) as t (t)}<button type="button" class="chip" aria-label="Show notes tagged {t}" onclick={() => go({ tag: t })}>#{t}</button>{/each}
								{#if n.source_capture_id}<a class="chip" href="/inbox/{n.source_capture_id}">Where it came from</a>{/if}
								<button type="button" class="chip" onclick={() => remove(n)}>Delete</button>
							</div>
						</div>
					{/if}
				</li>
			{/each}
		</ul>
	{:else}
		<EmptyState text={data.type || data.tag ? 'Nothing here yet.' : 'Ideas and memories Alfred notices land here.'} />
	{/if}
</main>
