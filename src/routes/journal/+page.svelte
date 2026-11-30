<script lang="ts">
	import { goto } from '$app/navigation';
	let { data } = $props();

	const TYPES = [
		{ id: '', label: 'All' },
		{ id: 'win', label: 'Wins' },
		{ id: 'struggle', label: 'Struggles' },
		{ id: 'gratitude', label: 'Gratitude' },
		{ id: 'intention', label: 'Intentions' }
	];
	const days = $derived.by(() => {
		const m = new Map<string, typeof data.entries>();
		for (const e of data.entries) m.set(e.date, [...(m.get(e.date) ?? []), e]);
		return [...m];
	});
	const long = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
	function go(params: Record<string, string>) {
		const u = new URLSearchParams({ month: data.month, type: data.type, tag: data.tag, ...params });
		for (const [k, v] of [...u]) if (!v) u.delete(k);
		void goto(`?${u}`, { keepFocus: true });
	}
</script>

<svelte:head><title>Journal · Alfred</title></svelte:head>

<main class="mx-auto max-w-xl px-5 pt-[max(2rem,env(safe-area-inset-top))]">
	<h1 class="text-3xl">Journal</h1>
	<div class="mt-4 flex flex-wrap items-center gap-2">
		{#each TYPES as t (t.id)}
			<button type="button" class="rounded-full px-3 py-2 text-sm {data.type === t.id ? 'bg-ink text-page' : 'bg-well'}" onclick={() => go({ type: t.id })}>{t.label}</button>
		{/each}
		<input type="month" class="field mt-0 ml-auto w-40" value={data.month} aria-label="Jump to month" onchange={(e) => go({ month: e.currentTarget.value })} />
	</div>
	{#if data.tag}<p class="mt-3 text-sm text-muted">Tagged “{data.tag}” · <button type="button" class="min-h-0 text-accent" onclick={() => go({ tag: '' })}>clear</button></p>{/if}

	<div class="mt-8 space-y-10">
		{#each days as [date, entries] (date)}
			<section>
				<h2 class="text-sm font-medium text-muted">{long(date)}</h2>
				<ul class="mt-3 space-y-5">
					{#each entries as e (e.id)}
						<li>
							<a href="/journal/{e.id}" class="block">
								<p class="prose-page line-clamp-4">{e.body}</p>
								{#if e.type !== 'reflection' || e.mood}
									<p class="mt-1 text-xs text-muted">{e.type !== 'reflection' ? e.type : ''}{e.mood ? ` · felt ${e.mood}/5` : ''}</p>
								{/if}
							</a>
						</li>
					{/each}
				</ul>
			</section>
		{:else}
			<p class="text-sm text-muted">Nothing written here yet. Tap the mic and say what's on your mind.</p>
		{/each}
	</div>
</main>
