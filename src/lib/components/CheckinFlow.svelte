<script lang="ts">
	// The evening check-in (owner's decision, 2026-11-30): one hand-written question
	// at a time, answered by voice or typing, every one skippable, saved as one page.
	import { onDestroy } from 'svelte';
	import { goto, invalidateAll } from '$app/navigation';
	import { CHECKIN_QUESTIONS } from '$lib/checkin-questions';
	import { api, outbox, type Capture } from '$lib/client/api';
	import NoticedChips from './NoticedChips.svelte';
	import Check from './ui/Check.svelte';
	import { checkin } from '$lib/client/checkin.svelte';
	import { clearDraft, loadDraft, saveDraft, type CheckinDraft } from '$lib/client/checkin-draft';
	import { RecorderError, startRecording, type Recording } from '$lib/client/recorder';
	import Icon from './ui/Icon.svelte';

	type Step = { kind: 'three' } | { kind: 'one-thing' } | { kind: 'question'; id: string; text: string; hint: string } | { kind: 'finish' } | { kind: 'review' };

	const steps = $derived<Step[]>([
		...(checkin.priorities.length ? [{ kind: 'three' } as Step] : checkin.intention ? [{ kind: 'one-thing' } as Step] : []),
		...CHECKIN_QUESTIONS.map((q) => ({ kind: 'question', id: q.id, text: q.text, hint: q.hint }) as Step),
		{ kind: 'finish' },
		{ kind: 'review' }
	]);

	let draft = $state<CheckinDraft>({ step: 0, answers: {} });
	let loadedFor = '';
	$effect(() => {
		if (checkin.open && loadedFor !== checkin.date) {
			loadedFor = checkin.date;
			draft = loadDraft(checkin.date) ?? { step: 0, answers: {} };
		}
	});
	$effect(() => {
		if (checkin.open && loadedFor) saveDraft(loadedFor, $state.snapshot(draft));
	});

	const step = $derived(steps[Math.min(draft.step, steps.length - 1)]);
	const questionCount = CHECKIN_QUESTIONS.length;
	const answered = $derived(CHECKIN_QUESTIONS.filter((q) => (draft.answers[q.id] ?? '').trim()));

	let recording = $state<Recording | null>(null);
	let listening = $state(false);
	let note = $state('');
	let saving = $state(false);
	let seconds = $state(0);
	let timer: ReturnType<typeof setInterval> | undefined;

	const next = () => ((note = ''), (draft.step = Math.min(draft.step + 1, steps.length - 1)));
	const back = () => ((note = ''), (draft.step = Math.max(draft.step - 1, 0)));

	async function speak() {
		note = '';
		try {
			recording = await startRecording({ store: outbox(), clientId: crypto.randomUUID() });
			seconds = 0;
			timer = setInterval(() => seconds++, 1000);
		} catch (e) {
			note = e instanceof RecorderError && e.code === 'denied' ? "Alfred can't use the microphone. Allow it in Settings → Safari → Microphone, or type instead." : 'The microphone did not start. Type instead.';
			return;
		}
	}

	async function stopSpeaking(id: string) {
		if (!recording) return;
		clearInterval(timer);
		const r = recording;
		recording = null;
		listening = true;
		const item = await r.stop();
		const texts: string[] = [];
		let failed = false;
		for (const part of item.parts ?? []) {
			const res = await fetch('/api/transcribe', { method: 'POST', headers: { 'content-type': part.mime.split(';')[0] }, body: new Blob(part.chunks, { type: part.mime }) }).catch(() => null);
			if (!res?.ok) {
				failed = true;
				break;
			}
			texts.push(((await res.json()) as { text: string }).text);
		}
		listening = false;
		if (failed) {
			// The recording stays on the device and is sent as its own entry: nothing is lost.
			note = "Couldn't turn that into text right now. It's saved and will appear in your journal as its own entry.";
			return;
		}
		await outbox().remove(item.client_id);
		const heard = texts.join(' ').trim();
		if (heard) draft.answers[id] = [draft.answers[id]?.trim(), heard].filter(Boolean).join(' ');
	}

	// After saving, Alfred reads the page; what it notices is shown right here.
	let noticed = $state<Capture | null>(null);
	let reading = $state(false);
	type Day = { shownUp: number; habitsDone: number; habitsAsked: number; missed: string[] };
	let day = $state<Day | null>(null);
	let chips = $state<NoticedChips | null>(null);

	async function toggleThree(i: number) {
		const p = checkin.priorities[i];
		p.done = !p.done;
		await api.patch('tasks', p.task_id, { status: p.done ? 'done' : 'todo' }).catch(() => (p.done = !p.done));
	}

	async function waitForNoticed(id: string) {
		reading = true;
		for (let i = 0; i < 15 && reading; i++) {
			await new Promise((r) => setTimeout(r, 2000));
			const c = await api.capture(id).catch(() => null);
			if (c && c.capture.status !== 'processing') {
				if (['review', 'question'].includes(c.capture.status) && (c.capture.proposal?.items.length || c.capture.status === 'question')) noticed = c.capture;
				break;
			}
		}
		reading = false;
	}

	function finish() {
		reading = false;
		day = null;
		if (chips?.pending()) void chips.save();
		noticed = null;
		checkin.close();
		loadedFor = '';
		void invalidateAll();
		void goto('/');
	}

	async function save() {
		saving = true;
		try {
			const r = await api.post<{ captureId: string | null; created: boolean; day?: Day }>('/api/checkin', {
				date: checkin.date,
				answers: draft.answers,
				mood: draft.mood,
				tomorrow: draft.tomorrow,
				oneThing: draft.oneThing
			});
			clearDraft(checkin.date);
			day = r.day ?? null;
			if (r.captureId && r.created) void waitForNoticed(r.captureId);
			else if (!day) finish();
		} catch {
			note = "Couldn't save just now. Your answers are kept on this device; try again in a moment.";
		} finally {
			saving = false;
		}
	}

	function close() {
		if (recording) void recording.stop();
		clearInterval(timer);
		recording = null;
		checkin.close();
	}

	onDestroy(() => clearInterval(timer));
	const fmt = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
</script>

<svelte:window onkeydown={(e) => e.key === 'Escape' && checkin.open && !reading && !noticed && close()} />

{#if checkin.open && (reading || noticed || day)}
	<div class="fixed inset-0 z-50 flex flex-col bg-page" role="dialog" aria-modal="true" aria-label="Evening check-in saved">
		<div class="mx-auto flex min-h-0 w-full max-w-xl flex-1 flex-col justify-center-safe gap-6 overflow-y-auto px-5 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1.25rem,env(safe-area-inset-bottom))]">
			<p class="eyebrow">Saved to your journal</p>
			{#if !noticed}<h1 class="text-[1.75rem]">Goodnight.</h1>{/if}
			{#if day}
				<div class="card flex flex-col gap-3">
					<p class="serif text-xl leading-snug">
						{day.habitsAsked ? `${day.habitsDone} of ${day.habitsAsked} habits today.` : 'Today is written down.'}
						That's {day.shownUp} {day.shownUp === 1 ? 'day' : 'days'} you've shown up.
					</p>
					{#if day.missed.length && day.habitsDone < day.habitsAsked}
						<p class="text-sm text-muted">Tomorrow's chance: {day.missed.join(', ')}.</p>
					{:else if day.habitsAsked}
						<p class="text-sm text-muted">Every habit done. That's how momentum starts.</p>
					{/if}
				</div>
			{/if}
			{#if noticed}
				<h1 class="text-[1.75rem]">Anything to keep?</h1>
				<NoticedChips bind:this={chips} capture={noticed} onchange={(c) => (c.status === 'review' || c.status === 'question' ? (noticed = c) : finish())} />
			{:else if reading}
				<p class="flex items-center gap-2 text-sm text-muted"><span class="h-2 w-2 animate-pulse rounded-full bg-accent"></span>Alfred is reading it for anything to keep…</p>
			{/if}
			<button type="button" class="{noticed || reading ? 'btn-ghost' : 'btn'} w-full" onclick={finish}>{noticed ? 'Done' : 'Goodnight'}</button>
		</div>
	</div>
{:else if checkin.open && step}
	<div class="fixed inset-0 z-50 flex flex-col bg-page" role="dialog" aria-modal="true" aria-label="Evening check-in">
		<div class="mx-auto flex w-full max-w-xl flex-1 flex-col px-5 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1.25rem,env(safe-area-inset-bottom))]">
			<div class="flex h-12 items-center justify-between">
				<button type="button" class="flex h-11 w-11 items-center justify-center rounded-full text-muted hover:bg-well" aria-label="Back" disabled={draft.step === 0} onclick={back}>
					{#if draft.step > 0}<Icon name="left" />{/if}
				</button>
				<div class="flex items-center gap-1.5" aria-label="Step {Math.min(draft.step + 1, steps.length)} of {steps.length}">
					{#each steps as _, i (i)}
						<span class="h-1.5 rounded-full transition-all {i === draft.step ? 'w-5 bg-accent' : i < draft.step ? 'w-1.5 bg-accent/50' : 'w-1.5 bg-line'}"></span>
					{/each}
				</div>
				<button type="button" class="flex h-11 w-11 items-center justify-center rounded-full text-muted hover:bg-well" aria-label="Close, keep my answers for later" onclick={close}>
					<Icon name="x" />
				</button>
			</div>

			<div class="flex min-h-0 flex-1 flex-col justify-center-safe gap-6 overflow-y-auto py-6">
				{#if step.kind === 'three'}
					<p class="eyebrow">This morning you picked</p>
					<h1 class="text-[1.75rem]">Which of your three got done?</h1>
					<ul class="rows">
						{#each checkin.priorities as p, i (p.task_id)}
							<li class="row">
								<Check checked={p.done} label="{p.done ? 'Not done' : 'Done'}: {p.title}" onclick={() => toggleThree(i)} />
								<span class="min-w-0 flex-1 leading-snug break-words {p.done ? 'text-muted line-through' : ''}">{p.title}</span>
							</li>
						{/each}
					</ul>
					<p class="text-sm text-muted">
						{checkin.priorities.filter((p) => p.done).length} of {checkin.priorities.length}. Whatever the number, the next questions are where the learning is.
					</p>
				{:else if step.kind === 'one-thing'}
					<p class="eyebrow">This morning you said</p>
					<p class="serif text-2xl leading-snug break-words">“{checkin.intention}”</p>
					<p class="text-muted">Did it happen?</p>
					<div class="grid grid-cols-3 gap-2">
						{#each [{ id: 'yes', label: 'Yes' }, { id: 'partly', label: 'Partly' }, { id: 'not_today', label: 'Not today' }] as o (o.id)}
							<button type="button" class="chip h-12 justify-center" aria-pressed={draft.oneThing === o.id} onclick={() => ((draft.oneThing = o.id as 'yes'), next())}>{o.label}</button>
						{/each}
					</div>
				{:else if step.kind === 'question'}
					<p class="eyebrow">Question {CHECKIN_QUESTIONS.findIndex((q) => q.id === step.id) + 1} of {questionCount}</p>
					<h1 class="text-[1.75rem]">{step.text}</h1>
					<p class="-mt-3 text-muted">{step.hint}</p>
					<textarea
						class="field prose-page min-h-44 text-[1.0625rem]"
						placeholder="Write, or tap the mic and say it…"
						aria-label={step.text}
						bind:value={draft.answers[step.id]}
					></textarea>
					<div class="flex items-center gap-3">
						{#if recording}
							<button type="button" class="btn flex-1" onclick={() => stopSpeaking(step.id)}><span class="h-2 w-2 animate-pulse rounded-full bg-accent"></span>Done · {fmt(seconds)}</button>
						{:else}
							<button type="button" class="btn-ghost flex-1" disabled={listening} onclick={speak}>
								<Icon name="mic" size={18} />{listening ? 'Listening back…' : 'Say it'}
							</button>
						{/if}
					</div>
				{:else if step.kind === 'finish'}
					<p class="eyebrow">Almost done</p>
					<div class="flex flex-col gap-3">
						<h2 class="text-xl">How did today feel?</h2>
						<div class="grid grid-cols-5 gap-2" role="group" aria-label="How today felt, 1 to 5">
							{#each [1, 2, 3, 4, 5] as m (m)}
								<button type="button" class="chip h-12 justify-center text-base" aria-pressed={draft.mood === m} onclick={() => (draft.mood = draft.mood === m ? undefined : m)}>{m}</button>
							{/each}
						</div>
						<div class="flex justify-between text-xs text-muted"><span>Heavy</span><span>Light</span></div>
					</div>
					<div class="flex flex-col gap-3">
						<h2 class="text-xl">One thing for tomorrow?</h2>
						<input class="field" placeholder="Optional" aria-label="One thing for tomorrow" bind:value={draft.tomorrow} />
					</div>
				{:else}
					<p class="eyebrow">Tonight's page</p>
					{#if answered.length}
						<article class="card flex max-h-[55dvh] flex-col gap-4 overflow-y-auto">
							{#each answered as q (q.id)}
								<div class="flex flex-col gap-1">
									<p class="text-xs font-semibold text-muted">{q.text}</p>
									<p class="prose-page text-[1.0625rem]">{draft.answers[q.id].trim()}</p>
								</div>
							{/each}
						</article>
					{:else}
						<p class="serif text-2xl leading-snug">A quiet evening. That's alright.</p>
						<p class="text-muted">Nothing to keep on the page tonight{draft.tomorrow?.trim() ? ', but tomorrow’s one thing is saved' : ''}.</p>
					{/if}
				{/if}
				{#if note}<p class="text-sm text-accent" role="alert">{note}</p>{/if}
			</div>

			{#if step.kind === 'review'}
				<button type="button" class="btn w-full" disabled={saving} onclick={save}>{saving ? 'Saving…' : answered.length ? 'Save to my journal' : 'Done'}</button>
			{:else if step.kind !== 'one-thing'}
				<div class="grid grid-cols-2 gap-3">
					<button type="button" class="btn-ghost" disabled={!!recording || listening} onclick={next}>Skip</button>
					<button type="button" class="btn" disabled={!!recording || listening} onclick={next}>Next</button>
				</div>
			{:else}
				<button type="button" class="btn-ghost w-full" onclick={next}>Skip</button>
			{/if}
		</div>
	</div>
{/if}
