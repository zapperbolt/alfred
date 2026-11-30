<script lang="ts">
	// Quick date chips instead of the raw browser date box: Today · Tomorrow · Weekend · Pick.
	import { quickDates, shortDate } from '$lib/dates';
	import Icon from './Icon.svelte';

	let { value = $bindable(''), today, onchange }: { value?: string; today: string; onchange?: (v: string) => void } = $props();
	const q = $derived(quickDates(today));
	let picker = $state<HTMLInputElement | null>(null);
	const custom = $derived(value && ![q.today, q.tomorrow, q.weekend].includes(value));

	function set(v: string) {
		value = value === v ? '' : v;
		onchange?.(value);
	}
</script>

<div class="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1">
	<button type="button" class="chip" aria-pressed={value === q.today} onclick={() => set(q.today)}>Today</button>
	<button type="button" class="chip" aria-pressed={value === q.tomorrow} onclick={() => set(q.tomorrow)}>Tomorrow</button>
	{#if q.weekend !== q.today && q.weekend !== q.tomorrow}
		<button type="button" class="chip" aria-pressed={value === q.weekend} onclick={() => set(q.weekend)}>Weekend</button>
	{/if}
	<label class="chip relative cursor-pointer {custom ? 'on' : ''}">
		<Icon name="calendar" size={16} />
		{custom ? shortDate(value) : 'Pick'}
		<input
			bind:this={picker}
			type="date"
			class="absolute inset-0 cursor-pointer text-base opacity-0"
			value={custom ? value : ''}
			aria-label="Pick a date"
			onchange={(e) => {
				value = e.currentTarget.value;
				onchange?.(value);
			}}
		/>
	</label>
</div>
