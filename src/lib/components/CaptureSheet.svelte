<script lang="ts">
	// The one place you talk to Alfred: speak or type, then your page appears,
	// saved, with whatever Alfred noticed underneath.
	import { onDestroy } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import { api, flushOutbox, outbox, type CaptureView } from '$lib/client/api';
	import { enqueueText } from '$lib/client/outbox';
	import { RecorderError, startRecording, type Recording } from '$lib/client/recorder';
	import { sheet } from '$lib/client/sheet.svelte';
	import EntryPage from './EntryPage.svelte';
	import CoachReply from './CoachReply.svelte';
import NoticedChips from './NoticedChips.svelte';

	let { autostart = true }: { autostart?: boolean } = $props();

	let recording = $state<Recording | null>(null);
	let elapsed = $state(0);
	let level = $state(0);
	let text = $state('');
	let error = $state('');
	let note = $state('');
	let view = $state<CaptureView | null>(null);
	let saved = $state(false);
	let chips = $state<NoticedChips | null>(null);
	let sending = $state(false);
	let timer: ReturnType<typeof setInterval> | undefined;
	let poller: ReturnType<typeof setTimeout> | undefined;

	/** Typing mode opens ready to type (the sheet is a dialog the person just opened). */
	const focusOnOpen = (el: HTMLElement) => el.focus();

	const fmt = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

	async function record() {
		error = '';
		try {
			recording = await startRecording({ store: outbox(), clientId: crypto.randomUUID(), replyTo: sheet.replyTo });
			elapsed = 0;
			const startedAt = Date.now();
			// A quick tick so the level bar moves with the voice; the clock still shows whole seconds.
			timer = setInterval(() => {
				elapsed = Math.floor((Date.now() - startedAt) / 1000);
				level = recording?.level() ?? 0;
			}, 200);
		} catch (e) {
			const code = e instanceof RecorderError ? e.code : 'failed';
			error =
				code === 'denied'
					? "Alfred can't use the microphone. Allow it in Settings → Safari → Microphone, or type instead."
					: code === 'unsupported'
						? "This browser can't record here. Type instead."
						: 'The microphone did not start. Try again, or type instead.';
			sheet.mode = 'type';
		}
	}

	async function deliver(clientId: string) {
		const r = await flushOutbox().catch(() => null);
		if (!r) {
			note = "Saved on this device. It will send as soon as Alfred can be reached.";
			return;
		}
		const sent = r.sent.find((s) => s.client_id === clientId);
		if (r.needsLogin) {
			location.href = '/login';
			return;
		}
		if (!sent) {
			const kept = r.kept.find((k) => k.client_id === clientId);
			note = kept?.last_error?.includes('resting')
				? "Saved on this device. Alfred's listening is resting until tomorrow; it will send then."
				: "Saved on this device. It will send as soon as you're back online.";
			return;
		}
		sheet.page(sent.capture_id);
		await load(sent.capture_id);
		saved = true;
		void invalidateAll();
	}

	async function stop() {
		if (!recording) return;
		clearInterval(timer);
		const r = recording;
		recording = null;
		note = 'Listening back…';
		const item = await r.stop();
		if (!item.parts?.length) {
			note = '';
			error = 'Nothing was recorded. Try again.';
			await outbox().remove(item.client_id);
			return;
		}
		await deliver(item.client_id);
		if (sheet.mode === 'page') note = '';
	}

	async function send() {
		const t = text.trim();
		if (!t || sending) return;
		sending = true;
		error = '';
		try {
			const item = await enqueueText(outbox(), t, sheet.replyTo);
			text = '';
			await deliver(item.client_id);
		} catch {
			error = "Couldn't keep that just now. Your words are still here; try again.";
		} finally {
			sending = false;
		}
	}

	async function load(id: string) {
		clearTimeout(poller);
		view = await api.capture(id);
		const started = Date.now();
		const tick = async () => {
			if (!view) return;
			// After sorting, keep listening a little longer for Alfred's reply (coach senate D1).
			const waitingForReply = !view.reply && !view.capture.reply_to && Date.now() - started < 30_000;
			if (view.capture.status !== 'processing' && !waitingForReply) return;
			if (Date.now() - started > 60_000) {
				note = 'Still working — check back in the Inbox.';
				return;
			}
			view = await api.capture(id);
			poller = setTimeout(tick, 1500);
		};
		poller = setTimeout(tick, 1500);
	}

	async function close() {
		if (recording) await stop();
		if (chips?.pending()) await chips.save();
		clearTimeout(poller);
		sheet.close();
		view = null;
		saved = false;
		note = '';
		error = '';
		void invalidateAll();
	}

	// Open in record mode: start listening straight away (the tap that opened us is the gesture).
	let started = false;
	$effect(() => {
		if (sheet.open && sheet.mode === 'record' && autostart && !started && !recording) {
			started = true;
			void record();
		}
		if (!sheet.open) started = false;
		if (sheet.open && sheet.mode === 'page' && sheet.captureId && view?.capture.id !== sheet.captureId) void load(sheet.captureId);
	});

	onDestroy(() => {
		clearInterval(timer);
		clearTimeout(poller);
	});

	function keydown(e: KeyboardEvent) {
		if (!sheet.open) return;
		if (e.key === 'Escape') void close();
		if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && sheet.mode !== 'page') {
			e.preventDefault();
			void send();
		}
	}
</script>

<svelte:window onkeydown={keydown} />

{#if sheet.open}
	<div class="fixed inset-0 z-40 bg-black/30 backdrop-blur-[2px]" role="presentation" onclick={close}></div>
	<div
		class="fixed inset-x-0 bottom-0 z-50 mx-auto max-h-[92dvh] max-w-xl overflow-y-auto rounded-t-3xl bg-page px-5 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl md:bottom-auto md:top-[10dvh] md:rounded-3xl"
		role="dialog"
		aria-modal="true"
		aria-label="Speak to Alfred"
		tabindex="-1"
	>
		<div class="mx-auto mb-4 h-1 w-10 rounded-full bg-line" aria-hidden="true"></div>

		{#if sheet.mode === 'page' && view}
			<p class="serif text-lg text-muted">
				{new Date(`${view.journal?.date ?? view.capture.created_at.slice(0, 10)}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })}
			</p>
			{#if view.journal}
				<div class="mt-3"><EntryPage journal={view.journal} raw={view.capture.raw_input} live /></div>
			{/if}
			{#if saved}<p class="fade-out mt-2 text-sm text-muted">Saved.</p>{/if}
			<hr class="my-5 border-line" />
			{#if view.capture.status === 'processing'}
				<p class="text-sm text-muted">Alfred is reading…</p>
			{:else}
				<NoticedChips bind:this={chips} capture={view.capture} onchange={(c) => view && (view = { ...view, capture: c })} />
			{/if}
			{#if view.reply}
				<CoachReply reply={view.reply} class="mt-5" onanswer={() => view?.reply && sheet.answer(view.reply.capture_id, view.reply.question)} />
			{/if}
			<div class="mt-6 flex justify-end"><button type="button" class="btn" onclick={close}>Done</button></div>
		{:else}
			{#if sheet.prompt}<p class="serif mb-4 text-xl leading-snug">{sheet.prompt}</p>{/if}

			{#if sheet.mode === 'type'}
				<textarea
					class="field min-h-40 text-lg"
					bind:value={text}
					placeholder="Write it down…"
					aria-label="Your entry"
					use:focusOnOpen
				></textarea>
				<div class="mt-3 flex items-center justify-between">
					<button type="button" class="btn-text -ml-1" onclick={() => ((sheet.mode = 'record'), record())}>Speak instead</button>
					<button type="button" class="btn" disabled={!text.trim() || sending} onclick={send}>{sending ? 'Saving…' : 'Save'}</button>
				</div>
			{:else}
				<div class="flex flex-col items-center gap-4 py-6">
					{#if recording}
						<div class="h-2 w-40 overflow-hidden rounded-full bg-well" aria-hidden="true">
							<div class="h-full rounded-full bg-accent transition-[width] duration-300" style="width: {Math.max(6, level * 100)}%"></div>
						</div>
						<p class="font-mono text-2xl tabular-nums" aria-live="off">{fmt(elapsed)}</p>
						<button type="button" class="btn h-16 w-40 text-base" onclick={stop}>Done</button>
						<button type="button" class="btn-text" onclick={async () => (await recording?.cancel(), (recording = null), clearInterval(timer), close())}>Cancel</button>
					{:else if !note}
						<button type="button" class="btn h-16 w-40 text-base" onclick={record}>Speak</button>
						<button type="button" class="btn-text" onclick={() => (sheet.mode = 'type')}>Type instead</button>
					{/if}
				</div>
			{/if}
			{#if note}<p class="text-center text-sm text-muted" role="status">{note}</p>{/if}
			{#if error}<p class="mt-2 text-sm text-accent" role="alert">{error}</p>{/if}
		{/if}
	</div>
{/if}

<style>
	.fade-out {
		animation: fade 2.5s ease forwards;
	}
	@keyframes fade {
		0%,
		60% {
			opacity: 1;
		}
		100% {
			opacity: 0;
		}
	}
</style>
