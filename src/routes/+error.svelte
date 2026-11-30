<script lang="ts">
	import { page } from '$app/state';
	import PageHeader from '$lib/components/ui/PageHeader.svelte';

	const missing = $derived(page.status === 404);
</script>

<svelte:head><title>{missing ? 'Not found' : 'Something went wrong'} · Alfred</title></svelte:head>

<main class="page">
	<PageHeader title={missing ? 'Not here' : 'Something went wrong'} back={{ href: '/', label: 'Today' }} />
	<p class="leading-relaxed text-muted">
		{missing ? 'This page does not exist, or what it showed has been deleted.' : 'Alfred tripped over that. Try again in a moment.'}
	</p>
	<div class="grid grid-cols-2 gap-3">
		<button type="button" class="btn-ghost" onclick={() => history.back()}>Go back</button>
		<a href="/" class="btn">Today</a>
	</div>
</main>
