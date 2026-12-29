import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRequestSpacer } from './request-spacer';

describe('createRequestSpacer', () => {
	beforeEach(() => {
		vi.useFakeTimers();
		vi.setSystemTime(10_000);
	});
	afterEach(() => vi.useRealTimers());

	it('lets the first request through at once', async () => {
		const space = createRequestSpacer(100);
		const done = vi.fn();

		space(new AbortController().signal).then(done);
		await vi.advanceTimersByTimeAsync(0);

		expect(done).toHaveBeenCalled();
	});

	it('delays a request that follows another one too closely', async () => {
		const space = createRequestSpacer(100);
		await space(new AbortController().signal);
		const done = vi.fn();

		space(new AbortController().signal).then(done);
		await vi.advanceTimersByTimeAsync(99);
		expect(done).not.toHaveBeenCalled();

		await vi.advanceTimersByTimeAsync(1);
		expect(done).toHaveBeenCalled();
	});

	it('spaces concurrent callers one after another', async () => {
		const space = createRequestSpacer(100);
		const times: number[] = [];
		const signal = new AbortController().signal;

		const all = Promise.all([0, 1, 2].map(() => space(signal).then(() => times.push(Date.now()))));
		await vi.advanceTimersByTimeAsync(300);
		await all;

		expect(times).toEqual([10_000, 10_100, 10_200]);
	});

	it('rejects with the abort reason when aborted while waiting', async () => {
		const space = createRequestSpacer(100);
		await space(new AbortController().signal);
		const controller = new AbortController();

		const waiting = space(controller.signal);
		controller.abort(new Error('stop'));

		await expect(waiting).rejects.toThrow('stop');
	});

	it('does not reserve a slot for an aborted caller', async () => {
		const space = createRequestSpacer(100);
		await space(new AbortController().signal);
		const controller = new AbortController();
		const aborted = space(controller.signal).catch(() => undefined);
		controller.abort();
		await aborted;

		const done = vi.fn();
		space(new AbortController().signal).then(done);
		await vi.advanceTimersByTimeAsync(100);

		expect(done).toHaveBeenCalled();
	});
});
