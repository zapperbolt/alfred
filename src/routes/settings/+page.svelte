<script lang="ts">
	import { onMount } from 'svelte';
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import { api } from '$lib/client/api';
	import { addPasskey } from '$lib/client/passkey';
	import PageHeader from '$lib/components/ui/PageHeader.svelte';
	import Section from '$lib/components/ui/Section.svelte';
	import type { SubmitFunction } from '@sveltejs/kit';

	let { data, form } = $props();
	let busy = $state(false);
	let note = $state('');
	const welcome = $derived(page.url.searchParams.has('passkey'));
	const zones = Intl.supportedValuesOf('timeZone');

	// Which form was sent last, so its message shows beside it rather than at the top.
	let sentFrom = $state('');
	let saving = $state('');
	// Keep what was picked on screen after saving (a reset would jump back to the first load).
	const keep =
		(name: string, reset = false): SubmitFunction =>
		() => {
			sentFrom = name;
			saving = name;
			return async ({ update }) => {
				await update({ reset });
				saving = '';
			};
		};

	async function add() {
		busy = true;
		note = (await addPasskey(data.passkeys.map((k) => k.id))) ?? 'Added. You can now unlock with this device.';
		busy = false;
		await invalidateAll();
	}
	let keyError = $state('');
	async function removeKey(k: { id: string; name: string }) {
		const last = data.passkeys.length === 1;
		if (!confirm(last ? 'Remove your only passkey? You will unlock with your passcode until you add one again.' : `Remove the passkey for ${k.name}?`)) return;
		keyError = '';
		const res = await fetch('/settings/passkey', { method: 'DELETE', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: k.id }) }).catch(() => null);
		if (!res?.ok) keyError = 'That did not remove. Try again.';
		await invalidateAll();
	}
	let generating = $state(false);
	let aiNote = $state('');
	async function generate() {
		if (generating) return;
		generating = true;
		aiNote = '';
		const r = await api.post<{ result: string }>('/api/reflect').catch((e: Error) => ({ result: e.message }));
		generating = false;
		aiNote = r.result === 'written' ? 'Done. Have a look on Today.' : r.result === 'paused' ? "Alfred's AI is resting until tomorrow." : r.result === 'empty' ? 'Nothing was written yesterday.' : r.result;
	}
	// Notifications: on iPhone they work once Alfred is added to the Home Screen (iOS 16.4+).
	let pushNote = $state('');
	let pushBusy = $state(false);
	let canPush = $state(true);
	onMount(() => (canPush = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window));
	function keyBytes(b64: string) {
		const s = atob(b64.replace(/-/g, '+').replace(/_/g, '/'));
		return Uint8Array.from(s, (c) => c.charCodeAt(0));
	}
	async function enablePush() {
		pushBusy = true;
		pushNote = '';
		try {
			if ((await Notification.requestPermission()) !== 'granted') {
				pushNote = 'Notifications are blocked. Allow them for Alfred in your phone or browser settings.';
				return;
			}
			const reg = await navigator.serviceWorker.ready;
			const { key } = (await (await fetch('/api/push')).json()) as { key: string };
			const existing = await reg.pushManager.getSubscription();
			const sub = existing ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) }));
			await api.post('/api/push', sub.toJSON() as Record<string, unknown>);
			const r = await api.post<{ sent: number }>('/api/push/test');
			pushNote = r.sent ? 'On. A test notification is on its way.' : 'Saved, but the test did not arrive. Try again in a minute.';
			await invalidateAll();
		} catch {
			pushNote = "Couldn't turn notifications on here. On iPhone, add Alfred to your Home Screen first, then open it from there.";
		} finally {
			pushBusy = false;
		}
	}
	const HOURS = Array.from({ length: 24 }, (_, h) => ({ h, label: `${String(h).padStart(2, '0')}:00` }));
	const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'not yet');
</script>

<svelte:head><title>Settings · Alfred</title></svelte:head>

{#snippet result(name: string)}
	{#if sentFrom === name && form?.error}<p class="text-sm text-accent" role="alert">{form.error}</p>{/if}
	{#if sentFrom === name && form?.saved}<p class="text-sm text-muted" role="status">Saved.</p>{/if}
{/snippet}

<main class="page">
	<PageHeader title="Settings" back={{ href: '/more', label: 'More' }} />

	<Section title="Face ID and Touch ID" card>
		{#if welcome && !data.passkeys.length}<p class="text-sm text-muted">You're set up. Add this device so you can unlock Alfred with a glance.</p>{/if}
		{#if data.passkeys.length}
			<ul class="rows">
				{#each data.passkeys as k (k.id)}
					<li class="flex min-h-11 items-center justify-between gap-3">
						<span class="min-w-0 truncate text-sm">{k.name}</span>
						<button type="button" class="btn-text -mr-1 shrink-0" onclick={() => removeKey(k)}>Remove</button>
					</li>
				{/each}
			</ul>
		{/if}
		<button type="button" class="btn-ghost w-full" onclick={add} disabled={busy}>Add this device</button>
		{#if note}<p class="text-sm text-muted" role="status">{note}</p>{/if}
		{#if keyError}<p class="text-sm text-accent" role="alert">{keyError}</p>{/if}
	</Section>

	<Section title="Your day" card>
		<form method="POST" action="?/timezone" use:enhance={keep('timezone')} class="flex items-end gap-2">
			<label class="min-w-0 flex-1"
				><span class="label">Timezone</span>
				<select name="timezone" class="field" value={data.timezone}>{#each zones as z (z)}<option value={z}>{z}</option>{/each}</select>
			</label>
			<button class="btn-ghost shrink-0" disabled={saving === 'timezone'}>Save</button>
		</form>
		{@render result('timezone')}
	</Section>

	<Section title="How Alfred looks out for you" card>
		<form method="POST" action="?/alfred" use:enhance={keep('alfred')} class="flex flex-col gap-4">
			<label class="flex items-start gap-3">
				<input type="checkbox" name="honest" checked={data.honest} class="mt-0.5 h-5 w-5 shrink-0 accent-accent" />
				<span class="flex flex-col"
					><span class="font-medium">Honest mode</span><span class="text-sm text-muted"
						>Alfred calls out excuses, pushed-back tasks and promises you made to yourself. Direct, never shaming.</span
					></span
				>
			</label>
			<div class="grid grid-cols-2 gap-3">
				<label
					><span class="label">Morning reminder</span>
					<select name="morning_hour" class="field" value={String(data.morningHour)}>
						<option value="-1">Off</option>{#each HOURS.slice(4, 12) as o (o.h)}<option value={String(o.h)}>{o.label}</option>{/each}
					</select>
				</label>
				<label
					><span class="label">Evening check-in</span>
					<select name="evening_hour" class="field" value={String(data.eveningHour)}>
						<option value="-1">Off</option>{#each HOURS.slice(17, 24) as o (o.h)}<option value={String(o.h)}>{o.label}</option>{/each}
					</select>
				</label>
			</div>
			<label
				><span class="label">Hours you have for tasks on a normal day</span>
				<select name="day_hours" class="field" value={String(data.dayHours)}
					>{#each Array.from({ length: 16 }, (_, i) => i + 1) as n (n)}<option value={String(n)}>{n} {n === 1 ? 'hour' : 'hours'}</option>{/each}</select
				>
			</label>
			<button class="btn-ghost w-full" disabled={saving === 'alfred'}>Save</button>
			{@render result('alfred')}
		</form>
		<div class="mt-1 flex flex-col gap-2 border-t border-line pt-4">
			<h3 class="font-medium">Notifications</h3>
			<p class="text-sm text-muted">
				{data.devices ? `On for ${data.devices} ${data.devices === 1 ? 'device' : 'devices'}.` : 'Off.'} Morning overview, evening check-in, events within the hour, and at most one nudge a day.
			</p>
			{#if canPush}
				<button type="button" class="btn-ghost w-full" disabled={pushBusy} onclick={enablePush}>{data.devices ? 'Turn on for this device too' : 'Turn on notifications'}</button>
			{:else}
				<p class="text-sm text-muted">This browser can't receive them. On iPhone, add Alfred to your Home Screen and open it from there.</p>
			{/if}
			{#if pushNote}<p class="text-sm text-muted" role="status">{pushNote}</p>{/if}
		</div>
	</Section>

	<Section title="Alfred's AI" card>
		<p class="text-sm text-muted">Used today: {data.usage}% of Alfred's share of the free daily allowance. It resets at 8am Singapore time.</p>
		<form method="POST" action="?/model" use:enhance={keep('model')} class="flex items-end gap-2">
			<label class="min-w-0 flex-1"
				><span class="label">Model for sorting, learnings and Ask</span>
				<select name="model" class="field" value={data.model}>{#each data.models as m (m.id)}<option value={m.id}>{m.label}</option>{/each}</select>
			</label>
			<button class="btn-ghost shrink-0" disabled={saving === 'model'}>Save</button>
		</form>
		{@render result('model')}
		<button type="button" class="btn-ghost w-full" disabled={generating} onclick={generate}>{generating ? 'Writing…' : "Write yesterday's learnings now"}</button>
		{#if aiNote}<p class="text-sm text-muted" role="status">{aiNote}</p>{/if}
	</Section>

	<Section title="Your data" card>
		<a class="btn-ghost w-full" href="/api/export" download>Export everything (JSON)</a>
		<p class="text-sm text-muted">Weekly backup: {when(data.lastBackup)}. The last 8 are kept.</p>
	</Section>

	<Section title="Passcode" card>
		<form method="POST" action="?/passcode" use:enhance={keep('passcode', true)} class="flex flex-col gap-3">
			<label><span class="label">Current passcode</span><input name="current" type="password" class="field" autocomplete="current-password" required /></label>
			<label><span class="label">New passcode</span><input name="next" type="password" class="field" autocomplete="new-password" minlength="6" required /></label>
			<button class="btn-ghost w-full" disabled={saving === 'passcode'}>Change passcode</button>
		</form>
		{@render result('passcode')}
		<p class="text-sm text-muted">Changing it signs out your other devices.</p>
	</Section>

	<div class="flex flex-col gap-3">
		<form method="POST" action="/logout"><button class="btn-ghost w-full">Sign out</button></form>
		<form
			method="POST"
			action="?/everywhere"
			onsubmit={(e) => {
				if (!confirm('Sign out on every device, this one too?')) e.preventDefault();
			}}
		>
			<button class="btn-ghost w-full">Sign out everywhere</button>
		</form>
	</div>
</main>
