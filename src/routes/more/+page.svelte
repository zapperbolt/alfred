<svelte:head><title>More · Alfred</title></svelte:head>

<main class="mx-auto max-w-xl px-5 pt-[max(2rem,env(safe-area-inset-top))]">
	<h1 class="text-3xl">More</h1>
	<ul class="mt-6 divide-y divide-line">
		{#each [{ href: '/goals', label: 'Goals', hint: 'What you are working towards' }, { href: '/notes', label: 'Notes', hint: 'Ideas, memories and Important' }, { href: '/inbox', label: 'Inbox', hint: 'Everything you said, exactly as said' }, { href: '/ask', label: 'Ask Alfred', hint: 'Search and ask about your own words' }, { href: '/settings', label: 'Settings', hint: 'Face ID, timezone, export' }] as l (l.href)}
			<li>
				<a href={l.href} class="flex items-center justify-between py-4">
					<span><span class="block font-medium">{l.label}</span><span class="block text-sm text-muted">{l.hint}</span></span>
					<span class="text-faint" aria-hidden="true">›</span>
				</a>
			</li>
		{/each}
	</ul>
</main>
