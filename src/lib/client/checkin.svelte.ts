// Whether the evening check-in is open, for which evening, and the morning's "one thing".
class CheckinState {
	open = $state(false);
	date = $state('');
	intention = $state<string | null>(null);

	show(date: string, intention: string | null) {
		this.date = date;
		this.intention = intention;
		this.open = true;
	}
	close() {
		this.open = false;
	}
}

export const checkin = new CheckinState();
