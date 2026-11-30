<script lang="ts">
	// Equal-width options on one line. Links when `href` is given (a nav), toggle buttons otherwise (a group).
	let { options, value, onselect, label }: { options: { id: string; label: string; href?: string }[]; value: string; onselect?: (id: string) => void; label: string } = $props();
	const links = $derived(options.some((o) => o.href));
</script>

{#if links}
	<nav class="seg" aria-label={label}>
		{#each options as o (o.id)}
			<a href={o.href} aria-current={value === o.id ? 'page' : undefined} data-sveltekit-noscroll>{o.label}</a>
		{/each}
	</nav>
{:else}
	<div class="seg" role="group" aria-label={label}>
		{#each options as o (o.id)}
			<button type="button" aria-pressed={value === o.id} onclick={() => onselect?.(o.id)}>{o.label}</button>
		{/each}
	</div>
{/if}
