<script lang="ts">
	import { onMount } from 'svelte';
	import { enhance } from '$app/forms';
	import { signInWithPasskey } from '$lib/client/passkey';
	let { data, form } = $props();

	let canPasskey = $state(false);
	let busy = $state(false);
	let sending = $state(false);
	let passkeyError = $state('');

	onMount(() => {
		canPasskey = data.hasPasskey && !!window.PublicKeyCredential;
	});

	async function unlock() {
		passkeyError = '';
		busy = true;
		const r = await signInWithPasskey();
		busy = false;
		if (r === 'ok') location.href = '/';
		else if (r === 'locked') passkeyError = 'Too many attempts. Try again in 15 minutes.';
		else if (r === 'failed') passkeyError = 'That did not work. Use your passcode.';
	}
</script>

<svelte:head><title>Alfred</title></svelte:head>

<main class="mx-auto flex min-h-[85dvh] max-w-sm flex-col justify-center px-5 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
	<h1 class="text-center text-4xl">Alfred</h1>
	<p class="mt-2 text-center text-sm text-muted">Welcome back.</p>
	<div class="card mt-8 flex flex-col gap-4">
		{#if canPasskey}
			<button type="button" class="btn w-full" onclick={unlock} disabled={busy}>Unlock with Face ID or Touch ID</button>
			{#if passkeyError}<p class="text-sm text-accent" role="alert">{passkeyError}</p>{/if}
		{/if}
		<form
			method="POST"
			class="flex flex-col gap-4"
			use:enhance={() => {
				sending = true;
				return async ({ update }) => {
					await update();
					sending = false;
				};
			}}
		>
			<label>
				<span class="label">Passcode</span>
				<input name="passcode" type="password" autocomplete="current-password" required class="field" />
			</label>
			<button class="{canPasskey ? 'btn-ghost' : 'btn'} w-full" disabled={sending}>{sending ? 'Unlocking…' : 'Unlock'}</button>
		</form>
		{#if form?.error}<p class="text-sm text-accent" role="alert">{form.error}</p>{/if}
	</div>
</main>
