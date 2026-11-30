<script lang="ts">
	import { goto, invalidateAll } from '$app/navigation';
	import { api, ApiError } from '$lib/client/api';
	import EmptyState from '$lib/components/ui/EmptyState.svelte';
	import Icon from '$lib/components/ui/Icon.svelte';
	import PageHeader from '$lib/components/ui/PageHeader.svelte';
	import Section from '$lib/components/ui/Section.svelte';

	let { data } = $props();
	type Person = (typeof data.people)[number];

	let query = $state('');
	let adding = $state(false);
	let name = $state('');
	let relation = $state('');
	let busy = $state(false);
	let error = $state('');

	const shown = $derived.by(() => {
		const q = query.trim().toLowerCase();
		return q ? data.people.filter((p) => p.name.toLowerCase().includes(q)) : data.people;
	});
	const soon = $derived(
		data.people.filter((p) => p.birthdayIn !== null && p.birthdayIn <= 30).sort((a, b) => (a.birthdayIn ?? 0) - (b.birthdayIn ?? 0) || a.name.localeCompare(b.name))
	);

	const inDays = (n: number) => (n === 0 ? 'today' : n === 1 ? 'tomorrow' : `in ${n} days`);
	const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
	const ago = (n: number) => (n <= 0 ? 'today' : n === 1 ? 'yesterday' : `${n} days ago`);
	function birthdayLine(p: Person) {
		return p.birthdayIn !== null && p.birthdayIn <= 30 ? `Birthday ${inDays(p.birthdayIn)}` : '';
	}
	function contactLine(p: Person) {
		if (p.daysSinceContact !== null) return `Last caught up ${ago(p.daysSinceContact)}`;
		return p.overdue ? 'Time to catch up' : '';
	}

	async function add() {
		if (!name.trim() || busy) return;
		busy = true;
		error = '';
		try {
			const p = await api.create('people', { name: name.trim(), relation: relation.trim() });
			name = '';
			relation = '';
			adding = false;
			await goto(`/people/${p.id as string}`);
		} catch (e) {
			error = e instanceof ApiError ? e.message : 'That did not save.';
			await invalidateAll();
		} finally {
			busy = false;
		}
	}
</script>

<svelte:head><title>People · Alfred</title></svelte:head>

<main class="page">
	<PageHeader title="People" subtitle="Birthdays, gift ideas and keeping in touch." back={{ href: '/more', label: 'More' }} />

	<div class="flex flex-col gap-3">
		<input class="field" type="search" bind:value={query} placeholder="Search by name" aria-label="Search people" />
		{#if !adding}
			<button type="button" class="btn-text accent self-end" onclick={() => ((adding = true), (error = ''))}><Icon name="plus" size={18} />Add person</button>
		{/if}
	</div>

	{#if adding}
		<form
			class="card flex flex-col gap-3"
			onsubmit={(e) => {
				e.preventDefault();
				void add();
			}}
		>
			<input class="field" bind:value={name} placeholder="Name" aria-label="Name" />
			<input class="field" bind:value={relation} placeholder="Relation, like friend or sister (optional)" aria-label="Relation" />
			<div class="grid grid-cols-2 gap-3">
				<button type="button" class="btn-ghost" onclick={() => ((adding = false), (error = ''))}>Cancel</button>
				<button class="btn" disabled={!name.trim() || busy}>Add</button>
			</div>
		</form>
	{/if}
	{#if error}<p class="text-sm text-accent" role="alert">{error}</p>{/if}

	{#if soon.length && !query.trim()}
		<Section title="Coming up">
			<div class="no-scrollbar -mx-5 flex gap-2 overflow-x-auto px-5">
				{#each soon as p (p.id)}
					<a href="/people/{p.id}" class="card flex w-36 shrink-0 flex-col gap-0.5">
						<span class="truncate font-medium">{p.name}</span>
						<span class="text-sm {p.birthdayIn === 0 ? 'text-accent' : 'text-muted'}">{p.birthdayIn === 0 ? 'Birthday today' : cap(inDays(p.birthdayIn ?? 0))}</span>
					</a>
				{/each}
			</div>
		</Section>
	{/if}

	{#if shown.length}
		<ul class="rows">
			{#each shown as p (p.id)}
				{@const bday = birthdayLine(p)}
				{@const contact = contactLine(p)}
				<li>
					<a href="/people/{p.id}" class="row">
						<span class="flex min-w-0 flex-1 flex-col">
							<span class="truncate leading-snug"><span class="font-medium">{p.name}</span>{#if p.relation}<span class="text-muted"> · {p.relation}</span>{/if}</span>
							{#if bday || contact}
								<span class="truncate text-xs text-muted">
									{bday}{#if bday && contact}{' · '}{/if}{#if contact}<span class={p.overdue ? 'text-accent' : ''}>{contact}</span>{/if}
								</span>
							{/if}
						</span>
						<Icon name="right" size={18} class="shrink-0 text-faint" />
					</a>
				</li>
			{/each}
		</ul>
	{:else if query.trim()}
		<EmptyState text="No one by that name." />
	{:else}
		<EmptyState text="People you mention land here, with birthdays and what to remember about them." />
	{/if}
</main>
