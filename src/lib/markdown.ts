// A tiny, safe markdown: paragraphs, **bold**, *em*, "- " lists and [kind:id]
// links to Alfred's own records. Everything else is escaped.

const ROUTES: Record<string, (id: string) => string> = {
	task: (id) => `/tasks?open=${id}`,
	goal: (id) => `/goals/${id}`,
	habit: (id) => `/habits/${id}`,
	journal: (id) => `/journal/${id}`,
	note: (id) => `/notes?open=${id}`,
	capture: (id) => `/inbox/${id}`
};

function escape(s: string): string {
	return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function inline(s: string): string {
	return escape(s)
		.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
		.replace(/(^|[^*])\*([^*\s][^*]*?)\*/g, '$1<em>$2</em>')
		.replace(/\[(task|goal|habit|journal|note|capture):([\w-]{1,64})\]/g, (_m, kind: string, id: string) => `<a href="${ROUTES[kind](id)}" class="text-accent">↗</a>`);
}

export function renderMarkdownSafe(md: string): string {
	const out: string[] = [];
	for (const block of md.replace(/\r\n?/g, '\n').split(/\n\s*\n/)) {
		const lines = block.split('\n').filter((l) => l.trim());
		if (!lines.length) continue;
		if (lines.every((l) => /^\s*[-•]\s+/.test(l))) out.push(`<ul>${lines.map((l) => `<li>${inline(l.replace(/^\s*[-•]\s+/, ''))}</li>`).join('')}</ul>`);
		else out.push(`<p>${lines.map(inline).join('<br>')}</p>`);
	}
	return out.join('');
}
