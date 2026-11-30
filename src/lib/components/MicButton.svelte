<script lang="ts">
	import { sheet } from '$lib/client/sheet.svelte';

	let { prompt = null }: { prompt?: string | null } = $props();
	let pressTimer: ReturnType<typeof setTimeout> | undefined;
	let long = false;
</script>

<!-- One tap: speak. Long-press: type. -->
<button
	type="button"
	class="fixed right-5 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-30 flex h-16 w-16 items-center justify-center rounded-full bg-ink text-page shadow-lg transition-transform active:scale-95 md:right-8 md:bottom-8"
	aria-label="Speak to Alfred (hold to type)"
	onpointerdown={() => {
		long = false;
		pressTimer = setTimeout(() => {
			long = true;
			sheet.show('type', prompt);
		}, 500);
	}}
	onpointerup={() => clearTimeout(pressTimer)}
	onpointerleave={() => clearTimeout(pressTimer)}
	onpointercancel={() => clearTimeout(pressTimer)}
	onclick={() => {
		if (!long) sheet.show('record', prompt);
	}}
	oncontextmenu={(e) => e.preventDefault()}
>
	<svg viewBox="0 0 24 24" class="h-7 w-7" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true">
		<rect x="9" y="3" width="6" height="11" rx="3" />
		<path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
	</svg>
</button>
