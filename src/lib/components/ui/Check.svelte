<script lang="ts">
	// A round checkbox: a true 22px circle inside a 44px tap area. `square` gives a step box.
	import Icon from './Icon.svelte';
	let { checked = false, label, square = false, onclick }: { checked?: boolean; label: string; square?: boolean; onclick: () => void } = $props();
</script>

<button type="button" class="-m-2.5 flex h-11 w-11 shrink-0 items-center justify-center" role="checkbox" aria-checked={checked} aria-label={label} {onclick}>
	<span
		class="flex h-[22px] w-[22px] items-center justify-center border-[1.5px] transition-colors {square ? 'rounded-md' : 'rounded-full'} {checked
			? 'border-accent bg-accent text-page'
			: 'border-faint'}"
	>
		{#if checked}<Icon name="check" size={14} />{/if}
	</span>
</button>
