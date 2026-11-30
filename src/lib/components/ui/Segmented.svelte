<script lang="ts">
	// Equal-width options on one line. Links when `href` is given, buttons otherwise.
	let { options, value, onselect, label }: { options: { id: string; label: string; href?: string }[]; value: string; onselect?: (id: string) => void; label: string } = $props();
</script>

<nav class="seg" aria-label={label}>
	{#each options as o (o.id)}
		{#if o.href}
			<a href={o.href} aria-current={value === o.id ? 'page' : undefined} data-sveltekit-noscroll>{o.label}</a>
		{:else}
			<button type="button" aria-pressed={value === o.id} onclick={() => onselect?.(o.id)}>{o.label}</button>
		{/if}
	{/each}
</nav>
