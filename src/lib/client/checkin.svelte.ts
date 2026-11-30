// Whether the evening check-in is open, for which evening, the morning's "one
// thing", and the morning's three (ticked off at the start of the check-in).
export type MorningPriority = { task_id: string; title: string; done: boolean };

class CheckinState {
	open = $state(false);
	date = $state('');
	intention = $state<string | null>(null);
	priorities = $state<MorningPriority[]>([]);

	show(date: string, intention: string | null, priorities: MorningPriority[] = []) {
		this.date = date;
		this.intention = intention;
		this.priorities = priorities;
		this.open = true;
	}
	close() {
		this.open = false;
	}
}

export const checkin = new CheckinState();
