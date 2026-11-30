<script lang="ts">
	import { enhance } from '$app/forms';
	let { form } = $props();
	let busy = $state(false);
</script>

<svelte:head><title>Set up Alfred</title></svelte:head>

<main class="mx-auto flex min-h-[85dvh] max-w-sm flex-col justify-center px-4">
	<h1 class="text-center text-4xl">Alfred</h1>
	<p class="mt-2 text-center text-sm text-muted">A quiet place for your thoughts.</p>
	<form
		method="POST"
		class="card mt-8 space-y-4 p-5"
		use:enhance={() => {
			busy = true;
			return async ({ update }) => {
				await update();
				busy = false;
			};
		}}
	>
		<label class="block text-sm font-medium">
			Setup code
			<input name="code" type="password" autocomplete="off" required class="field" />
		</label>
		<label class="block text-sm font-medium">
			Choose a passcode
			<input name="passcode" type="password" autocomplete="new-password" minlength="6" required class="field" />
		</label>
		<label class="block text-sm font-medium">
			Type it again
			<input name="confirm" type="password" autocomplete="new-password" minlength="6" required class="field" />
		</label>
		{#if form?.error}<p class="text-sm text-accent" role="alert">{form.error}</p>{/if}
		<button class="btn w-full" disabled={busy}>{busy ? 'Setting up…' : 'Begin'}</button>
	</form>
</main>
