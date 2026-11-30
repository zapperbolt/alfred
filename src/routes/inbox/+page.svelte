<script lang="ts">
	let { data } = $props();
	const LABEL: Record<string, string> = {
		processing: 'Reading…',
		waiting: 'Waits for tomorrow',
		question: 'Alfred asks',
		review: 'Alfred noticed',
		failed: 'Try again',
		filed: 'Kept',
		discarded: 'Kept, page only'
	};
	const when = (iso: string) => new Date(iso).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
</script>

<svelte:head><title>Inbox · Alfred</title></svelte:head>

<main class="mx-auto max-w-xl px-5 pt-[max(2rem,env(safe-area-inset-top))]">
	<h1 class="text-3xl">Inbox</h1>
	<p class="mt-1 text-sm text-muted">Everything you said, exactly as you said it.</p>
	<nav class="mt-4 flex gap-1">
		<a href="?" class="rounded-full px-3 py-2 text-sm {data.waiting ? 'bg-well' : 'bg-ink text-page'}">All</a>
		<a href="?waiting=1" class="rounded-full px-3 py-2 text-sm {data.waiting ? 'bg-ink text-page' : 'bg-well'}">Waiting for you</a>
	</nav>
	<ul class="mt-6 divide-y divide-line">
		{#each data.captures as c (c.id)}
			<li>
				<a href="/inbox/{c.id}" class="block py-3">
					<span class="flex items-center justify-between text-xs text-muted">
						<span>{when(c.created_at)} · {c.source === 'voice' ? 'said' : 'typed'}</span>
						<span class={['review', 'question', 'failed'].includes(c.status) ? 'text-accent' : ''}>{c.quick ? 'Note to self' : LABEL[c.status]}</span>
					</span>
					<span class="mt-1 line-clamp-2 block">{c.raw_input}</span>
				</a>
			</li>
		{:else}
			<li class="py-8 text-center text-sm text-muted">Nothing here.</li>
		{/each}
	</ul>
</main>
