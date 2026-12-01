<script lang="ts">
	import Icon, { type IconName } from '$lib/components/ui/Icon.svelte';
	import PageHeader from '$lib/components/ui/PageHeader.svelte';
	import Section from '$lib/components/ui/Section.svelte';

	type Link = { href: string; label: string; hint: string; icon: IconName };
	const GROUPS: { title: string; links: Link[] }[] = [
		{
			title: 'Your life',
			links: [
				{ href: '/habits', label: 'Habits', hint: 'Add, change or pause a habit', icon: 'habit' },
				{ href: '/goals', label: 'Goals', hint: 'What you are working towards', icon: 'target' },
				{ href: '/calendar', label: 'Calendar', hint: 'Trips, exams, birthdays and deadlines', icon: 'calendar' }
			]
		},
		{
			title: 'Kept for you',
			links: [
				{ href: '/notes', label: 'Notes', hint: 'Ideas, memories, decisions and links', icon: 'star' },
				{ href: '/people', label: 'People', hint: 'Who matters and what you know about them', icon: 'people' }
			]
		},
		{
			title: 'Alfred',
			links: [
				{ href: '/inbox', label: 'Everything you said', hint: 'Each entry exactly as said, and what Alfred sorted', icon: 'mic' },
				{ href: '/settings', label: 'Settings', hint: 'Face ID, reminders, honest mode, export', icon: 'gear' }
			]
		}
	];
</script>

<svelte:head><title>More · Alfred</title></svelte:head>

<main class="page wide">
	<PageHeader title="More" />
	<div class="grid gap-8 lg:grid-cols-3 lg:gap-10">
	{#each GROUPS as g (g.title)}
		<Section title={g.title}>
			<ul class="rows">
				{#each g.links as l (l.href)}
					<li>
						<a href={l.href} class="row">
							<span class="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-well text-muted"><Icon name={l.icon} size={18} /></span>
							<span class="min-w-0 flex-1">
								<span class="block leading-snug font-medium">{l.label}</span>
								<span class="block truncate text-sm text-muted">{l.hint}</span>
							</span>
							<Icon name="right" size={18} class="shrink-0 text-faint" />
						</a>
					</li>
				{/each}
			</ul>
		</Section>
	{/each}
	</div>
</main>
