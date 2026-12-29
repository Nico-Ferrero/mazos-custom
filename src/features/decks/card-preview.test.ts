import { describe, expect, it, vi } from 'vitest';
import { HttpError, type HttpClient } from '@/core/api/http.client';
import type { ScryfallCard } from '@/core/api/scryfall.types';
import { createCardPreviewLoader } from './card-preview';

const ID = '4f616706-ec97-4923-bb1e-11a69fbaa1f8';

function card(overrides: Partial<ScryfallCard> = {}): ScryfallCard {
	return { id: ID, name: 'Sol Ring', frame: '2015', layout: 'normal', oracle_text: '{T}: Add {C}{C}.', ...overrides };
}

function setup(get: (path: string) => Promise<unknown>) {
	const api = { get: vi.fn(get) } as unknown as HttpClient;
	const space = vi.fn(async (signal: AbortSignal) => {
		if (signal.aborted) throw signal.reason;
	});
	const loader = createCardPreviewLoader({ api, space, capacity: 2 });
	return { api, space, loader };
}

describe('createCardPreviewLoader', () => {
	it('fetches the card by id through the request spacer', async () => {
		const { api, space, loader } = setup(async () => card());
		const signal = new AbortController().signal;

		const result = await loader.load(ID, signal);

		expect(result?.oracle_text).toBe('{T}: Add {C}{C}.');
		expect(space).toHaveBeenCalledWith(signal);
		expect(api.get).toHaveBeenCalledWith(`/cards/${ID}`, { signal });
	});

	it('serves a loaded card from the cache without a second request', async () => {
		const { api, space, loader } = setup(async () => card());

		await loader.load(ID, new AbortController().signal);
		const again = await loader.load(ID, new AbortController().signal);

		expect(again?.name).toBe('Sol Ring');
		expect(api.get).toHaveBeenCalledTimes(1);
		expect(space).toHaveBeenCalledTimes(1);
		expect(loader.peek(ID)?.name).toBe('Sol Ring');
	});

	it('caches a card Scryfall does not know as null', async () => {
		const { api, loader } = setup(async () => {
			throw new HttpError(404, undefined, 'https://api/cards/x');
		});

		expect(await loader.load(ID, new AbortController().signal)).toBeNull();
		expect(await loader.load(ID, new AbortController().signal)).toBeNull();
		expect(loader.peek(ID)).toBeNull();
		expect(api.get).toHaveBeenCalledTimes(1);
	});

	it('does not cache failures, so the next open retries', async () => {
		let calls = 0;
		const { api, loader } = setup(async () => {
			calls += 1;
			if (calls === 1) throw new Error('network down');
			return card();
		});

		await expect(loader.load(ID, new AbortController().signal)).rejects.toThrow('network down');
		expect(loader.peek(ID)).toBeUndefined();

		expect((await loader.load(ID, new AbortController().signal))?.name).toBe('Sol Ring');
		expect(api.get).toHaveBeenCalledTimes(2);
	});

	it('rejects without a request when aborted before its turn', async () => {
		const { api, loader } = setup(async () => card());
		const controller = new AbortController();
		controller.abort();

		await expect(loader.load(ID, controller.signal)).rejects.toBeDefined();
		expect(api.get).not.toHaveBeenCalled();
		expect(loader.peek(ID)).toBeUndefined();
	});

	it('does not cache a request aborted in flight', async () => {
		const controller = new AbortController();
		const { loader } = setup(async () => {
			controller.abort();
			throw new DOMException('Aborted', 'AbortError');
		});

		await expect(loader.load(ID, controller.signal)).rejects.toBeDefined();
		expect(loader.peek(ID)).toBeUndefined();
	});

	it('evicts the least recently used card past its capacity', async () => {
		const { loader } = setup(async (path) => card({ id: path }));
		const signal = new AbortController().signal;

		await loader.load('a', signal);
		await loader.load('b', signal);
		await loader.load('c', signal);

		expect(loader.peek('a')).toBeUndefined();
		expect(loader.peek('c')).toBeDefined();
	});
});
