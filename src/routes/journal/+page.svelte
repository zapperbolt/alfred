<script lang="ts">
	import { goto } from '$app/navigation';
	import EmptyState from '$lib/components/ui/EmptyState.svelte';
	import MonthNav from '$lib/components/ui/MonthNav.svelte';
	import PageHeader from '$lib/components/ui/PageHeader.svelte';
	let { data } = $props();

	const TYPES = [
		{ id: '', label: 'All' },
		{ id: 'win', label: 'Wins' },
		{ id: 'struggle', label: 'Struggles' },
		{ id: 'gratitude', label: 'Gratitude' },
		{ id: 'intention', label: 'Intentions' }
	];
	// This month on this device's calendar (not UTC, which runs ahead or behind near midnight).
	const now = new Date();
	const thisMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
	const days = $derived.by(() => {
		const m = new Map<string, typeof data.entries>();
		for (const e of data.entries) m.set(e.date, [...(m.get(e.date) ?? []), e]);
		return [...m];
	});
	const long = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
	const isCheckin = (tags: string) => tags.includes('"checkin"');
	function go(params: Record<string, string>) {
		const u = new URLSearchParams({ month: data.month, type: data.type, tag: data.tag, ...params });
		for (const [k, v] of [...u]) if (!v) u.delete(k);
		void goto(`?${u}`, { keepFocus: true, noScroll: true });
	}
</script>

<svelte:head><title>Journal · Alfred</title></svelte:head>

<main class="page">
	<PageHeader title="Journal" />
	<div class="flex flex-col gap-3">
		<div class="no-scrollbar -mx-5 flex gap-2 overflow-x-auto px-5">
			{#each TYPES as t (t.id)}
				<button type="button" class="chip" aria-pressed={data.type === t.id} onclick={() => go({ type: t.id })}>{t.label}</button>
			{/each}
		</div>
		<MonthNav month={data.month || thisMonth} max={thisMonth} onchange={(m) => go({ month: m === thisMonth && !data.month ? '' : m })} />
		{#if data.tag}
			<p class="flex items-center gap-2 text-sm text-muted">
				<span class="min-w-0 truncate">Tagged “{data.tag}”</span>
				<button type="button" class="btn-text accent shrink-0" onclick={() => go({ tag: '' })}>Clear</button>
			</p>
		{/if}
	</div>

	{#each days as [date, entries] (date)}
		<section class="flex flex-col gap-3">
			<h2 class="font-sans text-sm font-semibold tracking-normal text-muted">{long(date)}</h2>
			{#each entries as e (e.id)}
				<a href="/journal/{e.id}" class="card flex flex-col gap-2">
					{#if isCheckin(e.tags)}<span class="eyebrow">Evening check-in</span>{:else if e.type === 'intention'}<span class="eyebrow">One thing</span>{/if}
					<p class="prose-page line-clamp-5 text-[1.0625rem] break-words">{e.body}</p>
					{#if (e.type !== 'reflection' && e.type !== 'intention') || e.mood}
						<p class="flex gap-3 text-xs text-muted">
							{#if e.type !== 'reflection' && e.type !== 'intention'}<span class="capitalize">{e.type}</span>{/if}
							{#if e.mood}<span>Felt {e.mood}/5</span>{/if}
						</p>
					{/if}
				</a>
			{/each}
		</section>
	{:else}
		<EmptyState text="Nothing written here yet. Tap the mic and say what's on your mind." />
	{/each}
</main>
