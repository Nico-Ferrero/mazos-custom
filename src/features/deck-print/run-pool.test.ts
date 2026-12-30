import { describe, expect, it, vi } from 'vitest';
import { runPool, withRetry } from './run-pool';

function deferred<T>() {
	let resolve!: (value: T) => void;
	const promise = new Promise<T>((r) => (resolve = r));
	return { promise, resolve };
}

describe('runPool', () => {
	it('never runs more than `limit` workers at once and keeps results in order', async () => {
		let running = 0;
		let peak = 0;
		const results = await runPool([1, 2, 3, 4, 5, 6, 7], 3, async (item) => {
			running += 1;
			peak = Math.max(peak, running);
			await new Promise((r) => setTimeout(r, 5));
			running -= 1;
			return item * 10;
		});
		expect(peak).toBe(3);
		expect(results).toEqual([
			{ ok: true, value: 10 },
			{ ok: true, value: 20 },
			{ ok: true, value: 30 },
			{ ok: true, value: 40 },
			{ ok: true, value: 50 },
			{ ok: true, value: 60 },
			{ ok: true, value: 70 },
		]);
	});

	it('records failures without stopping the other items', async () => {
		const results = await runPool(['a', 'b'], 2, async (item) => {
			if (item === 'a') throw new Error('boom');
			return item;
		});
		expect(results[0]).toMatchObject({ ok: false });
		expect(results[1]).toEqual({ ok: true, value: 'b' });
	});

	it('reports progress after each finished item', async () => {
		const onSettled = vi.fn();
		await runPool([1, 2, 3], 2, async (item) => item, { onSettled });
		expect(onSettled.mock.calls.map(([done]) => done)).toEqual([1, 2, 3]);
	});

	it('stops starting items and rejects when aborted', async () => {
		const controller = new AbortController();
		const gate = deferred<void>();
		const started: number[] = [];
		const run = runPool(
			[1, 2, 3, 4],
			1,
			async (item) => {
				started.push(item);
				await gate.promise;
				return item;
			},
			{ signal: controller.signal },
		);
		controller.abort();
		gate.resolve();
		await expect(run).rejects.toMatchObject({ name: 'AbortError' });
		expect(started).toEqual([1]);
	});
});

describe('withRetry', () => {
	it('retries a failing call up to the given attempts', async () => {
		const fn = vi.fn().mockRejectedValueOnce(new Error('flaky')).mockResolvedValueOnce('ok');
		await expect(withRetry(fn, { attempts: 3, delayMs: 0 })).resolves.toBe('ok');
		expect(fn).toHaveBeenCalledTimes(2);
	});

	it('gives up with the last error after the last attempt', async () => {
		const fn = vi.fn().mockRejectedValue(new Error('down'));
		await expect(withRetry(fn, { attempts: 2, delayMs: 0 })).rejects.toThrow('down');
		expect(fn).toHaveBeenCalledTimes(2);
	});

	it('does not retry once aborted', async () => {
		const controller = new AbortController();
		const fn = vi.fn().mockImplementation(async () => {
			controller.abort();
			throw new DOMException('Aborted', 'AbortError');
		});
		await expect(withRetry(fn, { attempts: 3, delayMs: 0, signal: controller.signal })).rejects.toMatchObject({
			name: 'AbortError',
		});
		expect(fn).toHaveBeenCalledTimes(1);
	});
});
