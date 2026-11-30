<script lang="ts">
	// The morning check-in: your three for today, what could get in the way, and
	// your energy. One screen at a time, each skippable, about a minute.
	import { invalidateAll } from '$app/navigation';
	import { api, ApiError } from '$lib/client/api';
	import Icon from './ui/Icon.svelte';

	type Candidate = { id: string; title: string; due_date: string | null };
	let { open = $bindable(false), candidates, today }: { open: boolean; candidates: Candidate[]; today: string } = $props();

	let step = $state(0);
	let picked = $state<({ task_id: string; title: string } | { title: string })[]>([]);
	let typed = $state('');
	let obstacle = $state('');
	let energy = $state<number | null>(null);
	let saving = $state(false);
	let note = $state('');
	const STEPS = 3;

	const isPicked = (id: string) => picked.some((p) => 'task_id' in p && p.task_id === id);
	function toggle(c: Candidate) {
		if (isPicked(c.id)) picked = picked.filter((p) => !('task_id' in p && p.task_id === c.id));
		else if (picked.length < 3) picked = [...picked, { task_id: c.id, title: c.title }];
	}
	function addTyped() {
		const t = typed.trim();
		if (!t || picked.length >= 3) return;
		picked = [...picked, { title: t }];
		typed = '';
	}
	async function save() {
		saving = true;
		note = '';
		try {
			await api.post('/api/morning', { priorities: picked.map((p) => ('task_id' in p ? { task_id: p.task_id } : { title: p.title })), obstacle, energy });
			open = false;
			step = 0;
			await invalidateAll();
		} catch (e) {
			note = e instanceof ApiError ? e.message : "Couldn't save just now. Try again in a moment.";
		} finally {
			saving = false;
		}
	}
	const when = (d: string | null) => (!d ? '' : d < today ? 'from before' : d === today ? 'today' : new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', timeZone: 'UTC' }));
</script>

<svelte:window onkeydown={(e) => open && e.key === 'Escape' && (open = false)} />

{#if open}
	<div class="fixed inset-0 z-50 flex flex-col bg-page" role="dialog" aria-modal="true" aria-label="Morning check-in">
		<div class="mx-auto flex w-full max-w-xl flex-1 flex-col px-5 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1.25rem,env(safe-area-inset-bottom))]">
			<div class="flex h-12 items-center justify-between">
				<button type="button" class="flex h-11 w-11 items-center justify-center rounded-full text-muted hover:bg-well" aria-label="Back" disabled={step === 0} onclick={() => (step = Math.max(0, step - 1))}>
					{#if step > 0}<Icon name="left" />{/if}
				</button>
				<div class="flex items-center gap-1.5" aria-label="Step {step + 1} of {STEPS}">
					{#each Array(STEPS) as _, i (i)}
						<span class="h-1.5 rounded-full transition-all {i === step ? 'w-5 bg-accent' : i < step ? 'w-1.5 bg-accent/50' : 'w-1.5 bg-line'}"></span>
					{/each}
				</div>
				<button type="button" class="flex h-11 w-11 items-center justify-center rounded-full text-muted hover:bg-well" aria-label="Close" onclick={() => (open = false)}><Icon name="x" /></button>
			</div>

			<div class="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto py-6">
				{#if step === 0}
					<p class="eyebrow">Good morning</p>
					<h1 class="text-[1.75rem]">What are your three for today?</h1>
					<p class="-mt-3 text-muted">The three things that would make today count. Pick or write them.</p>
					{#if picked.length}
						<ol class="flex flex-col gap-2">
							{#each picked as p, i (i)}
								<li class="flex min-h-12 items-center gap-3 rounded-2xl border border-accent bg-accent-soft px-4">
									<span class="serif w-5 shrink-0 text-lg text-accent">{i + 1}</span>
									<span class="min-w-0 flex-1 leading-snug break-words">{p.title}</span>
									<button type="button" class="-mr-2 flex h-11 w-11 items-center justify-center text-muted" aria-label="Remove {p.title}" onclick={() => (picked = picked.filter((_, j) => j !== i))}><Icon name="x" size={18} /></button>
								</li>
							{/each}
						</ol>
					{/if}
					{#if picked.length < 3}
						<form
							class="flex gap-2"
							onsubmit={(e) => {
								e.preventDefault();
								addTyped();
							}}
						>
							<input class="field flex-1" bind:value={typed} placeholder="Write one" aria-label="Write a priority" />
							<button class="btn-ghost w-12 px-0" disabled={!typed.trim()} aria-label="Add"><Icon name="plus" /></button>
						</form>
						{#if candidates.length}
							<div class="flex flex-col gap-2">
								<p class="eyebrow">Or pick from your list</p>
								<ul class="rows">
									{#each candidates.filter((c) => !isPicked(c.id)).slice(0, 8) as c (c.id)}
										<li>
											<button type="button" class="row w-full text-left" onclick={() => toggle(c)}>
												<span class="h-[22px] w-[22px] shrink-0 rounded-full border-[1.5px] border-faint"></span>
												<span class="min-w-0 flex-1 leading-snug break-words">{c.title}</span>
												{#if c.due_date}<span class="shrink-0 text-xs text-muted">{when(c.due_date)}</span>{/if}
											</button>
										</li>
									{/each}
								</ul>
							</div>
						{/if}
					{/if}
				{:else if step === 1}
					<p class="eyebrow">Before you start</p>
					<h1 class="text-[1.75rem]">What could get in the way?</h1>
					<p class="-mt-3 text-muted">Your phone, a mood, a person, a plan. Naming it takes some of its power away.</p>
					<textarea class="field prose-page min-h-36 text-[1.0625rem]" bind:value={obstacle} placeholder="Optional" aria-label="What could get in the way"></textarea>
				{:else}
					<p class="eyebrow">Last one</p>
					<h1 class="text-[1.75rem]">How's your energy?</h1>
					<div class="grid grid-cols-5 gap-2" role="group" aria-label="Energy, 1 to 5">
						{#each [1, 2, 3, 4, 5] as m (m)}
							<button type="button" class="chip h-12 justify-center text-base" aria-pressed={energy === m} onclick={() => (energy = energy === m ? null : m)}>{m}</button>
						{/each}
					</div>
					<div class="flex justify-between text-xs text-muted"><span>Running on empty</span><span>Full</span></div>
					{#if picked.length}
						<div class="card flex flex-col gap-2">
							<p class="eyebrow">Today's three</p>
							{#each picked as p, i (i)}<p class="flex gap-2 leading-snug"><span class="serif w-4 shrink-0 text-accent">{i + 1}</span><span class="min-w-0 break-words">{p.title}</span></p>{/each}
							{#if obstacle.trim()}<p class="text-sm text-muted">Watch out for: {obstacle.trim()}</p>{/if}
						</div>
					{/if}
				{/if}
				{#if note}<p class="text-sm text-accent" role="alert">{note}</p>{/if}
			</div>

			{#if step < STEPS - 1}
				<div class="grid grid-cols-2 gap-3">
					<button type="button" class="btn-ghost" onclick={() => step++}>Skip</button>
					<button type="button" class="btn" onclick={() => (step === 0 && typed.trim() ? addTyped() : null, step++)}>Next</button>
				</div>
			{:else}
				<button type="button" class="btn w-full" disabled={saving} onclick={save}>{saving ? 'Saving…' : 'Start the day'}</button>
			{/if}
		</div>
	</div>
{/if}
