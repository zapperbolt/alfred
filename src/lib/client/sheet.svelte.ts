// Which capture sheet is open, shared by the mic button and every page.
export type SheetMode = 'record' | 'type' | 'evening' | 'page';

class SheetState {
	open = $state(false);
	mode = $state<SheetMode>('record');
	/** The prompt line shown above the mic, e.g. the evening question. */
	prompt = $state<string | null>(null);
	/** The capture being shown once saved. */
	captureId = $state<string | null>(null);

	show(mode: SheetMode, prompt: string | null = null) {
		this.mode = mode;
		this.prompt = prompt;
		this.captureId = null;
		this.open = true;
	}
	page(captureId: string) {
		this.captureId = captureId;
		this.mode = 'page';
		this.open = true;
	}
	close() {
		this.open = false;
	}
}

export const sheet = new SheetState();
