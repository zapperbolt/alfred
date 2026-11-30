<script lang="ts">
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import { api } from '$lib/client/api';
	import { addPasskey } from '$lib/client/passkey';

	let { data, form } = $props();
	let busy = $state(false);
	let note = $state('');
	const welcome = $derived(page.url.searchParams.has('passkey'));
	const zones = Intl.supportedValuesOf('timeZone');

	async function add() {
		busy = true;
		note = (await addPasskey(data.passkeys.map((k) => k.id))) ?? 'Added. You can now unlock with this device.';
		busy = false;
		await invalidateAll();
	}
	async function removeKey(id: string) {
		await fetch('/settings/passkey', { method: 'DELETE', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id }) });
		await invalidateAll();
	}
	async function generate() {
		note = '';
		const r = await api.post<{ result: string }>('/api/reflect').catch((e: Error) => ({ result: e.message }));
		note = r.result === 'written' ? 'Done. Have a look on Today.' : r.result === 'paused' ? "Alfred's AI is resting until tomorrow." : r.result === 'empty' ? 'Nothing was written yesterday.' : r.result;
	}
	const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'Not yet');
</script>

<svelte:head><title>Settings · Alfred</title></svelte:head>

<main class="mx-auto max-w-xl space-y-6 px-5 pt-[max(2rem,env(safe-area-inset-top))]">
	<h1 class="text-3xl">Settings</h1>
	{#if form?.error}<p class="text-sm text-accent" role="alert">{form.error}</p>{/if}
	{#if form?.saved}<p class="text-sm text-muted" role="status">Saved.</p>{/if}

	<section class="card space-y-3 p-4">
		<h2 class="text-lg">Face ID and Touch ID</h2>
		{#if welcome && !data.passkeys.length}<p class="text-sm text-muted">You're set up. Add this device so you can unlock Alfred with a glance.</p>{/if}
		<ul class="space-y-1 text-sm">
			{#each data.passkeys as k (k.id)}
				<li class="flex items-center justify-between">
					<span>Passkey from your {k.name}</span>
					<button type="button" class="min-h-0 text-xs text-muted" onclick={() => removeKey(k.id)}>Remove</button>
				</li>
			{/each}
		</ul>
		<button type="button" class="btn-ghost w-full" onclick={add} disabled={busy}>Add this device</button>
		{#if note}<p class="text-sm text-muted" role="status">{note}</p>{/if}
	</section>

	<section class="card space-y-4 p-4">
		<h2 class="text-lg">Your day</h2>
		<form method="POST" action="?/timezone" use:enhance class="flex items-end gap-2">
			<label class="flex-1 text-sm">Timezone
				<select name="timezone" class="field" value={data.timezone}>{#each zones as z (z)}<option value={z}>{z}</option>{/each}</select>
			</label>
			<button class="btn-ghost">Save</button>
		</form>
	</section>

	<section class="card space-y-4 p-4">
		<h2 class="text-lg">Alfred's AI</h2>
		<p class="text-sm text-muted">Used today: {data.usage}% of Alfred's share of the free daily allowance. It resets at 8am Singapore time.</p>
		<form method="POST" action="?/model" use:enhance class="flex items-end gap-2">
			<label class="flex-1 text-sm">Model for sorting, learnings and Ask
				<select name="model" class="field" value={data.model}>{#each data.models as m (m.id)}<option value={m.id}>{m.label}</option>{/each}</select>
			</label>
			<button class="btn-ghost">Save</button>
		</form>
		<button type="button" class="btn-ghost w-full" onclick={generate}>Generate yesterday's learnings now</button>
	</section>

	<section class="card space-y-3 p-4">
		<h2 class="text-lg">Your data</h2>
		<a class="btn-ghost w-full" href="/api/export" download>Export everything (JSON)</a>
		<p class="text-xs text-muted">Weekly backup: {when(data.lastBackup)}. The last 8 are kept.</p>
	</section>

	<section class="card space-y-3 p-4">
		<h2 class="text-lg">Passcode</h2>
		<form method="POST" action="?/passcode" use:enhance class="space-y-3">
			<input name="current" type="password" class="field" autocomplete="current-password" placeholder="Current passcode" aria-label="Current passcode" required />
			<input name="next" type="password" class="field" autocomplete="new-password" minlength="6" placeholder="New passcode" aria-label="New passcode" required />
			<button class="btn-ghost w-full">Change passcode</button>
		</form>
		<p class="text-xs text-muted">Changing it signs out your other devices.</p>
	</section>

	<div class="flex flex-col gap-2 pb-8">
		<form method="POST" action="/logout"><button class="btn-ghost w-full">Sign out</button></form>
		<form method="POST" action="?/everywhere"><button class="btn-ghost w-full">Sign out everywhere</button></form>
	</div>
</main>
