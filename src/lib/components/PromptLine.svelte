<script lang="ts">
	// One question for the day, above the mic. Tap it to answer by voice.
	import { sheet } from '$lib/client/sheet.svelte';
	let { prompt }: { prompt: string } = $props();
</script>

<button type="button" class="group w-full text-left" onclick={() => sheet.show('record', prompt)}>
	<p class="serif text-2xl leading-snug text-ink md:text-3xl">{prompt}</p>
	<p class="mt-2 text-sm text-muted group-hover:text-accent">Tap to answer, out loud or in writing</p>
</button>
