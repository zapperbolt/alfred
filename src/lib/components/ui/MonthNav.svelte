<script lang="ts">
	import { monthLabel, shiftMonth } from '$lib/dates';
	import Icon from './Icon.svelte';
	let { month, onchange, max }: { month: string; onchange: (m: string) => void; max: string } = $props();
</script>

<div class="flex items-center justify-between">
	<button type="button" class="flex h-11 w-11 items-center justify-center rounded-full text-muted hover:bg-well" aria-label="Previous month" onclick={() => onchange(shiftMonth(month, -1))}>
		<Icon name="left" />
	</button>
	<span class="serif text-lg">{monthLabel(month)}</span>
	<button
		type="button"
		class="flex h-11 w-11 items-center justify-center rounded-full text-muted hover:bg-well disabled:opacity-30"
		aria-label="Next month"
		disabled={month >= max}
		onclick={() => onchange(shiftMonth(month, 1))}
	>
		<Icon name="right" />
	</button>
</div>
