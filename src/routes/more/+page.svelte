<script lang="ts">
	import Icon, { type IconName } from '$lib/components/ui/Icon.svelte';
	import PageHeader from '$lib/components/ui/PageHeader.svelte';
	import Section from '$lib/components/ui/Section.svelte';

	type Link = { href: string; label: string; hint: string; icon: IconName };
	const GROUPS: { title: string; links: Link[] }[] = [
		{
			title: 'Plan',
			links: [
				{ href: '/calendar', label: 'Calendar', hint: 'Trips, exams, birthdays and deadlines', icon: 'calendar' },
				{ href: '/goals', label: 'Goals', hint: 'What you are working towards', icon: 'target' }
			]
		},
		{
			title: 'People & memory',
			links: [
				{ href: '/people', label: 'People', hint: 'Who matters and what you know about them', icon: 'people' },
				{ href: '/notes', label: 'Notes', hint: 'Ideas, memories, decisions and links', icon: 'star' },
				{ href: '/timeline', label: 'Timeline', hint: 'Your life in order', icon: 'timeline' }
			]
		},
		{
			title: 'Looking back',
			links: [
				{ href: '/reviews', label: 'Reviews', hint: 'Each week and month, looked back on', icon: 'book' },
				{ href: '/patterns', label: 'Patterns', hint: 'What goes with a good day', icon: 'trend' },
				{ href: '/inbox', label: 'Inbox', hint: 'Everything you said, exactly as said', icon: 'mic' },
				{ href: '/ask', label: 'Ask', hint: 'Search and ask about your own words', icon: 'keyboard' }
			]
		},
		{
			title: 'Settings',
			links: [{ href: '/settings', label: 'Settings', hint: 'Face ID, reminders, honest mode, export', icon: 'gear' }]
		}
	];
</script>

<svelte:head><title>More · Alfred</title></svelte:head>

<main class="page">
	<PageHeader title="More" />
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
</main>
