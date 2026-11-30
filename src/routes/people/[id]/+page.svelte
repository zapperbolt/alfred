<script lang="ts">
	import { goto, invalidateAll } from '$app/navigation';
	import { api, ApiError } from '$lib/client/api';
	import EmptyState from '$lib/components/ui/EmptyState.svelte';
	import Icon from '$lib/components/ui/Icon.svelte';
	import PageHeader from '$lib/components/ui/PageHeader.svelte';
	import Section from '$lib/components/ui/Section.svelte';
	import { addDays } from '$lib/time';

	let { data } = $props();
	const p = $derived(data.person);

	const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
	const EVERY = [7, 14, 30, 60, 90];

	let error = $state('');
	let line = $state('');
	// Birthday: a full date, or day and month only when the year is not known.
	let noYear = $state(false);
	let bMonth = $state('');
	let bDay = $state('');
	$effect.pre(() => {
		const b = data.person.birthday;
		if (b?.startsWith('--')) {
			noYear = true;
			bMonth = b.slice(2, 4);
			bDay = b.slice(5, 7);
		} else if (b) noYear = false;
	});

	const pad = (n: number) => String(n).padStart(2, '0');
	const short = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
	const withYear = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
	const ago = (n: number) => (n <= 0 ? 'today' : n === 1 ? 'yesterday' : `${n} days ago`);

	const birthdayLine = $derived.by(() => {
		if (p.birthdayIn === null || !p.birthday) return '';
		const when = p.birthdayIn === 0 ? 'today' : p.birthdayIn === 1 ? 'tomorrow' : `in ${p.birthdayIn} days`;
		if (p.birthday.startsWith('--')) return `Birthday ${when}`;
		const age = Number(addDays(data.today, p.birthdayIn).slice(0, 4)) - Number(p.birthday.slice(0, 4));
		return p.birthdayIn === 0 ? `Turns ${age} today` : `Turns ${age} ${when}`;
	});
	const contactLine = $derived(p.daysSinceContact === null ? 'Not caught up yet' : `Last caught up ${ago(p.daysSinceContact)}`);
	const overdue = $derived(!!p.contact_every_days && (p.daysSinceContact === null || p.daysSinceContact > p.contact_every_days));
	const everyOptions = $derived(p.contact_every_days && !EVERY.includes(p.contact_every_days) ? [...EVERY, p.contact_every_days].sort((a, b) => a - b) : EVERY);

	async function save(body: Record<string, unknown>): Promise<boolean> {
		error = '';
		let ok = true;
		try {
			await api.patch('people', p.id, body);
		} catch (e) {
			error = e instanceof ApiError ? e.message : 'That did not save.';
			ok = false;
		}
		await invalidateAll();
		return ok;
	}

	function toggleNoYear() {
		noYear = !noYear;
		if (noYear && p.birthday && !p.birthday.startsWith('--')) void save({ birthday: `--${p.birthday.slice(5)}` });
		if (noYear && !p.birthday) {
			bMonth = '';
			bDay = '';
		}
	}
	function saveDayMonth() {
		if (bMonth && bDay) void save({ birthday: `--${bMonth}-${bDay}` });
	}
	let adding = $state(false);
	async function addLine() {
		const text = line.trim();
		if (!text || adding) return;
		adding = true;
		const entry = `${short(data.today)}: ${text}`;
		if (await save({ notes: p.notes ? `${p.notes}\n${entry}` : entry })) line = '';
		adding = false;
	}
	async function remove() {
		if (!confirm(`Delete ${p.name}? What you remember about them goes too.`)) return;
		try {
			await api.remove('people', p.id);
			await goto('/people');
		} catch (e) {
			error = e instanceof ApiError ? e.message : 'That did not delete.';
		}
	}
</script>

<svelte:head><title>{p.name} · Alfred</title></svelte:head>

<main class="page">
	<PageHeader title={p.name} subtitle={p.relation || undefined} back={{ href: '/people', label: 'People' }} />
	{#if error}<p class="-mt-4 text-sm text-accent" role="alert">{error}</p>{/if}

	<div class="grid grid-cols-2 gap-3">
		<label><span class="label">Name</span><input class="field" value={p.name} onchange={(e) => e.currentTarget.value.trim() && save({ name: e.currentTarget.value.trim() })} /></label>
		<label><span class="label">Relation</span><input class="field" value={p.relation} placeholder="Friend" onchange={(e) => save({ relation: e.currentTarget.value.trim() })} /></label>
	</div>

	<Section title="Birthday">
		{#if noYear}
			<div class="grid grid-cols-2 gap-3">
				<select class="field" bind:value={bDay} onchange={saveDayMonth} aria-label="Day">
					<option value="">Day</option>
					{#each Array.from({ length: 31 }, (_, i) => pad(i + 1)) as d (d)}<option value={d}>{Number(d)}</option>{/each}
				</select>
				<select class="field" bind:value={bMonth} onchange={saveDayMonth} aria-label="Month">
					<option value="">Month</option>
					{#each MONTHS as m, i (m)}<option value={pad(i + 1)}>{m}</option>{/each}
				</select>
			</div>
		{:else}
			<input
				class="field"
				type="date"
				aria-label="Birthday"
				value={p.birthday && !p.birthday.startsWith('--') ? p.birthday : ''}
				onchange={(e) => save({ birthday: e.currentTarget.value || null })}
			/>
		{/if}
		{#if birthdayLine}<p class="text-sm {p.birthdayIn === 0 ? 'text-accent' : 'text-muted'}">{birthdayLine}</p>{/if}
		<div class="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
			<button type="button" class="chip" aria-pressed={noYear} onclick={toggleNoYear}>I don't know the year</button>
			{#if p.birthday}
				<button type="button" class="btn-text" onclick={() => save({ birthday: null })}>Clear birthday</button>
			{/if}
		</div>
	</Section>

	<Section title="Keeping in touch">
		<div class="flex items-center justify-between gap-3">
			<span class="min-w-0 text-sm {overdue ? 'text-accent' : 'text-muted'}">{contactLine}</span>
			<button type="button" class="btn-ghost shrink-0" disabled={p.daysSinceContact === 0} onclick={() => save({ last_contact: data.today })}>Caught up today</button>
		</div>
		<label
			><span class="label">Keep in touch every</span>
			<select class="field" value={p.contact_every_days ? String(p.contact_every_days) : ''} onchange={(e) => save({ contact_every_days: e.currentTarget.value ? Number(e.currentTarget.value) : null })}>
				<option value="">Off</option>
				{#each everyOptions as n (n)}<option value={String(n)}>{n} days</option>{/each}
			</select>
		</label>
	</Section>

	<Section title="Things to remember">
		<form
			class="flex gap-2"
			onsubmit={(e) => {
				e.preventDefault();
				void addLine();
			}}
		>
			<input class="field flex-1" bind:value={line} placeholder="Add a line" aria-label="Add a line" />
			<button class="btn-ghost w-12 shrink-0 px-0!" disabled={!line.trim() || adding} aria-label="Add line"><Icon name="plus" /></button>
		</form>
		<textarea class="field" value={p.notes} placeholder="What they told you, what they like" aria-label="Things to remember" onchange={(e) => save({ notes: e.currentTarget.value })}></textarea>
	</Section>

	<Section title="Gift ideas">
		<textarea class="field" value={p.gifts} placeholder="Ideas for presents" aria-label="Gift ideas" onchange={(e) => save({ gifts: e.currentTarget.value })}></textarea>
	</Section>

	<Section title="Events">
		{#if p.events.length}
			<ul class="rows">
				{#each p.events as e (e.id)}
					<li>
						<a href="/calendar?month={e.date.slice(0, 7)}&day={e.date}" class="row">
							<span class="flex min-w-0 flex-1 flex-col">
								<span class="truncate leading-snug">{e.title}</span>
								<span class="text-xs text-muted">{withYear(e.date)}{e.time ? ` · ${e.time}` : ''}</span>
							</span>
							<Icon name="right" size={18} class="shrink-0 text-faint" />
						</a>
					</li>
				{/each}
			</ul>
		{:else}
			<EmptyState text="Events with {p.name} show up here." />
		{/if}
	</Section>

	<button type="button" class="btn-text self-center" onclick={remove}>Delete {p.name}</button>
</main>
