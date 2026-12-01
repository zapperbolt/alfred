// Which capture sheet is open, shared by the mic button and every page.
export type SheetMode = 'record' | 'type' | 'evening' | 'page';

class SheetState {
	open = $state(false);
	mode = $state<SheetMode>('record');
	/** The prompt line shown above the mic, e.g. the evening question. */
	prompt = $state<string | null>(null);
	/** The capture being shown once saved. */
	captureId = $state<string | null>(null);
	/** Answering one of Alfred's questions: the capture it was asked about. */
	replyTo = $state<string | null>(null);

	show(mode: SheetMode, prompt: string | null = null) {
		this.mode = mode;
		this.prompt = prompt;
		this.captureId = null;
		this.replyTo = null;
		this.open = true;
	}
	/** Answer Alfred's question, by voice (or typing). */
	answer(captureId: string, question: string, mode: SheetMode = 'record') {
		this.show(mode, question);
		this.replyTo = captureId;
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
