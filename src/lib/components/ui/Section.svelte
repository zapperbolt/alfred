<script lang="ts">
	// One section style everywhere: a title row (with an optional action) and a body.
	import type { Snippet } from 'svelte';
	let { title, action, children, card = false }: { title?: string; action?: Snippet; children: Snippet; card?: boolean } = $props();
</script>

<section class="flex flex-col gap-3 {card ? 'card' : ''}">
	{#if title || action}
		<div class="flex min-h-7 items-center gap-3 {title ? 'justify-between' : 'justify-end'}">
			{#if title}<h2>{title}</h2>{/if}
			{#if action}{@render action()}{/if}
		</div>
	{/if}
	{@render children()}
</section>
