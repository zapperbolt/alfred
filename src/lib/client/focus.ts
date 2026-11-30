/** Svelte action: focus an element once it is on screen (a step's text box). */
export function focusOnMount(node: HTMLElement) {
	const id = requestAnimationFrame(() => node.focus({ preventScroll: true }));
	return { destroy: () => cancelAnimationFrame(id) };
}
