// The evening check-in draft lives on the device until it is saved, so closing
// the app never loses an answer. Storage can be unavailable: then it just isn't kept.
export type CheckinDraft = { step: number; answers: Record<string, string>; mood?: number; tomorrow?: string; oneThing?: 'yes' | 'partly' | 'not_today' };

const key = (date: string) => `checkin:${date}`;

export function loadDraft(date: string): CheckinDraft | null {
	try {
		const raw = localStorage.getItem(key(date));
		return raw ? (JSON.parse(raw) as CheckinDraft) : null;
	} catch {
		return null;
	}
}

export function saveDraft(date: string, draft: CheckinDraft): void {
	try {
		localStorage.setItem(key(date), JSON.stringify(draft));
	} catch {
		/* not kept */
	}
}

export function clearDraft(date: string): void {
	try {
		localStorage.removeItem(key(date));
	} catch {
		/* nothing to clear */
	}
}

/** True the first time a due check-in is seen for an evening; never again that evening. */
export function shouldAutoOpen(status: 'not_yet' | 'due' | 'done', date: string): boolean {
	if (status !== 'due') return false;
	try {
		if (localStorage.getItem(`checkin-auto:${date}`)) return false;
		localStorage.setItem(`checkin-auto:${date}`, '1');
		return true;
	} catch {
		return false;
	}
}
