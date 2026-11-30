import { describe, expect, it } from 'vitest';
import { renderMarkdownSafe } from './markdown';

describe('renderMarkdownSafe', () => {
	it('escapes everything that is not our small markdown', () => {
		expect(renderMarkdownSafe('<script>alert(1)</script>')).not.toContain('<script>');
		expect(renderMarkdownSafe('a & b')).toContain('a &amp; b');
	});
	it('bold, emphasis and line breaks', () => {
		expect(renderMarkdownSafe('**a**')).toContain('<strong>a</strong>');
		expect(renderMarkdownSafe('*b*')).toContain('<em>b</em>');
	});
	it('links [kind:id] to the record', () => {
		expect(renderMarkdownSafe('see [journal:j1]')).toContain('<a href="/journal/j1"');
		expect(renderMarkdownSafe('[task:t1]')).toContain('href="/tasks?open=t1"');
		expect(renderMarkdownSafe('[capture:c1]')).toContain('href="/inbox/c1"');
		expect(renderMarkdownSafe('[foo:x]')).toBe('<p>[foo:x]</p>');
		expect(renderMarkdownSafe('[journal:"><script>]')).not.toContain('<script>');
	});
	it('lists', () => {
		const html = renderMarkdownSafe('- a\n- b');
		expect(html).toContain('<ul>');
		expect(html.match(/<li>/g)).toHaveLength(2);
	});
});
