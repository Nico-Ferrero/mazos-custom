export type PoolResult<T> = { ok: true; value: T } | { ok: false; error: unknown };

function abortError(signal: AbortSignal): unknown {
	return signal.reason ?? new DOMException('Aborted', 'AbortError');
}

function isAbortError(error: unknown): boolean {
	return error instanceof DOMException && error.name === 'AbortError';
}

// Runs `worker` over `items` with at most `limit` in flight. Failures are collected, not thrown;
// aborting stops new items from starting and rejects with an AbortError.
export async function runPool<I, T>(
	items: readonly I[],
	limit: number,
	worker: (item: I, index: number) => Promise<T>,
	options: { signal?: AbortSignal; onSettled?: (done: number, total: number) => void } = {},
): Promise<PoolResult<T>[]> {
	const { signal, onSettled } = options;
	const results: PoolResult<T>[] = new Array(items.length);
	let next = 0;
	let done = 0;

	async function lane() {
		while (next < items.length) {
			if (signal?.aborted) return;
			const index = next++;
			try {
				results[index] = { ok: true, value: await worker(items[index], index) };
			} catch (error) {
				results[index] = { ok: false, error };
			}
			if (signal?.aborted) return;
			done += 1;
			onSettled?.(done, items.length);
		}
	}

	await Promise.all(Array.from({ length: Math.min(limit, items.length) }, lane));
	if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
	return results;
}

function wait(ms: number, signal?: AbortSignal): Promise<void> {
	return new Promise((resolve, reject) => {
		if (signal?.aborted) return reject(abortError(signal));
		const timer = setTimeout(() => {
			signal?.removeEventListener('abort', onAbort);
			resolve();
		}, ms);
		function onAbort() {
			clearTimeout(timer);
			reject(abortError(signal!));
		}
		signal?.addEventListener('abort', onAbort, { once: true });
	});
}

// Calls `fn` until it succeeds, up to `attempts` times, waiting longer after each failure.
export async function withRetry<T>(
	fn: () => Promise<T>,
	{ attempts, delayMs, signal }: { attempts: number; delayMs: number; signal?: AbortSignal },
): Promise<T> {
	let lastError: unknown;
	for (let attempt = 1; attempt <= attempts; attempt += 1) {
		try {
			return await fn();
		} catch (error) {
			lastError = error;
			if (signal?.aborted || isAbortError(error) || attempt === attempts) break;
			await wait(delayMs * attempt, signal);
		}
	}
	throw lastError;
}
