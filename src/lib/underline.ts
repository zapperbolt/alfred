// Splits a tidied page into plain and changed pieces, so every changed word can
// be faintly underlined (senate D4), whatever order the edits came in.
export type Piece = { text: string; changed: boolean };

function escapeRe(s: string): string {
	return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function underlinePieces(text: string, edits: { from: string; to: string }[]): Piece[] {
	const ranges: [number, number][] = [];
	for (const e of edits) {
		const to = e.to.trim();
		if (!to) continue;
		const re = new RegExp(`(?<![\\p{L}\\p{N}'])${escapeRe(to)}(?![\\p{L}\\p{N}'])`, 'gu');
		for (const m of text.matchAll(re)) {
			const r: [number, number] = [m.index!, m.index! + to.length];
			if (!ranges.some(([a, b]) => r[0] < b && a < r[1])) {
				ranges.push(r);
				break;
			}
		}
	}
	ranges.sort((a, b) => a[0] - b[0]);
	const out: Piece[] = [];
	let at = 0;
	for (const [a, b] of ranges) {
		if (a > at) out.push({ text: text.slice(at, a), changed: false });
		out.push({ text: text.slice(a, b), changed: true });
		at = b;
	}
	if (at < text.length) out.push({ text: text.slice(at), changed: false });
	return out;
}
