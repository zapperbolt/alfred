<script lang="ts">
	// Alfred's answer to something you said (coach senate D1): your own words back,
	// and one question. Visibly Alfred's, never part of your page.
	import type { CoachReplyView } from '$lib/client/api';
	import Icon from './ui/Icon.svelte';

	let { reply, onanswer, class: cls = '' }: { reply: Pick<CoachReplyView, 'quote' | 'question' | 'answer_capture_id'>; onanswer?: () => void; class?: string } = $props();
</script>

<section class="flex flex-col gap-2 rounded-card border-l-2 border-accent bg-well/70 py-3 pr-4 pl-4 {cls}" aria-label="Alfred">
	<span class="text-xs font-semibold tracking-wide text-accent uppercase">Alfred</span>
	<p class="leading-relaxed">You said <span class="serif">“{reply.quote}”</span>.</p>
	<p class="serif text-lg leading-snug">{reply.question}</p>
	{#if onanswer && !reply.answer_capture_id}
		<button type="button" class="btn-text -ml-1 flex items-center gap-1.5 self-start" onclick={onanswer}><Icon name="mic" size={16} />Answer</button>
	{:else if reply.answer_capture_id}
		<span class="text-sm text-muted">You answered.</span>
	{/if}
</section>
