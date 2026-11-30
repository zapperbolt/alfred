<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import { addPasskey } from '$lib/client/passkey';
	let { data } = $props();

	let busy = $state(false);
	let note = $state('');
	const welcome = $derived(page.url.searchParams.has('passkey'));

	async function add() {
		busy = true;
		note = (await addPasskey(data.passkeys.map((k) => k.id))) ?? 'Added. You can now unlock with this device.';
		busy = false;
		await invalidateAll();
	}
</script>

<svelte:head><title>Settings · Alfred</title></svelte:head>

<main class="mx-auto max-w-xl space-y-6 px-4 py-8">
	<h1 class="text-3xl">Settings</h1>

	<section class="card space-y-3 p-4">
		<h2 class="text-lg">Face ID and Touch ID</h2>
		{#if welcome && !data.passkeys.length}<p class="text-sm text-muted">You're set up. Add this device so you can unlock Alfred with a glance.</p>{/if}
		{#each data.passkeys as k (k.id)}
			<p class="text-sm">Passkey from your {k.name}</p>
		{/each}
		<button type="button" class="btn-ghost w-full" onclick={add} disabled={busy}>Add this device</button>
		{#if note}<p class="text-sm text-muted" role="status">{note}</p>{/if}
	</section>

	<form method="POST" action="/logout">
		<button class="btn-ghost w-full">Sign out</button>
	</form>
</main>
