<script lang="ts">
	import Icon from './Icon.svelte';
	let { title, subtitle, back }: { title: string; subtitle?: string; back?: { href: string; label: string } } = $props();
</script>

<header class="flex flex-col gap-1">
	{#if back}
		<a href={back.href} class="btn-text -ml-1.5 gap-0.5 self-start"><Icon name="left" size={18} />{back.label}</a>
	{/if}
	<h1>{title}</h1>
	{#if subtitle}<p class="text-sm text-muted">{subtitle}</p>{/if}
</header>
