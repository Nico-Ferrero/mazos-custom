// Resolves when the caller may send its request, keeping at least `delayMs` between requests.
// Callers queue in order; an aborted caller rejects with the abort reason and frees its slot.
export type RequestSpacer = (signal: AbortSignal) => Promise<void>;

export function createRequestSpacer(delayMs: number, now: () => number = Date.now): RequestSpacer {
	let nextSlotAt = 0;

	return (signal) =>
		new Promise<void>((resolve, reject) => {
			if (signal.aborted) return reject(signal.reason);
			const startAt = Math.max(now(), nextSlotAt);
			const previousSlot = nextSlotAt;
			nextSlotAt = startAt + delayMs;
			if (startAt <= now()) return resolve();

			const release = () => {
				signal.removeEventListener('abort', onAbort);
				resolve();
			};
			const timer = setTimeout(release, startAt - now());
			function onAbort() {
				clearTimeout(timer);
				// Give the slot back when nobody queued behind this caller.
				if (nextSlotAt === startAt + delayMs) nextSlotAt = previousSlot;
				reject(signal.reason);
			}
			signal.addEventListener('abort', onAbort, { once: true });
		});
}
