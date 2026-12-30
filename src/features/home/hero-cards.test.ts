import { describe, expect, it, vi } from 'vitest';
import type { HttpClient } from '@/core/api/http.client';
import type { ScryfallCard } from '@/core/api/scryfall.types';
import { fetchHeroCards } from './hero-cards';

function card(name: string, overrides: Partial<ScryfallCard> = {}): ScryfallCard {
	return {
		id: `id-${name}`,
		name,
		artist: `Artist of ${name}`,
		frame: '2015',
		layout: 'normal',
		image_uris: {
			small: '',
			normal: `https://img/${name}.jpg`,
			large: '',
			png: '',
			art_crop: '',
			border_crop: '',
		},
		...overrides,
	};
}

function fakeApi(get: (path: string, options?: { query?: Record<string, unknown> }) => Promise<unknown>) {
	return { get: vi.fn(get) } as unknown as HttpClient;
}

describe('fetchHeroCards', () => {
	it('requests each card by exact name and maps it to a hero card', async () => {
		const api = fakeApi(async (_path, options) => card(String(options?.query?.exact)));

		const result = await fetchHeroCards(api, ['Counterspell', 'Lightning Bolt']);

		expect(api.get).toHaveBeenCalledWith('/cards/named', { query: { exact: 'Counterspell' } });
		expect(result).toEqual([
			{ name: 'Counterspell', artist: 'Artist of Counterspell', imageUrl: 'https://img/Counterspell.jpg' },
			{ name: 'Lightning Bolt', artist: 'Artist of Lightning Bolt', imageUrl: 'https://img/Lightning Bolt.jpg' },
		]);
	});

	it('skips cards that fail to load or have no single-face image', async () => {
		const api = fakeApi(async (_path, options) => {
			const name = String(options?.query?.exact);
			if (name === 'Broken') throw new Error('network down');
			if (name === 'Double Faced') return card(name, { image_uris: undefined });
			return card(name);
		});

		const result = await fetchHeroCards(api, ['Broken', 'Double Faced', 'Sol Ring']);

		expect(result.map((c) => c.name)).toEqual(['Sol Ring']);
	});

	it('waits for its turn before every request', async () => {
		const events: string[] = [];
		const api = fakeApi(async (_path, options) => {
			events.push(`get ${String(options?.query?.exact)}`);
			return card(String(options?.query?.exact));
		});
		const wait = vi.fn(async () => {
			events.push('wait');
		});

		await fetchHeroCards(api, ['Counterspell', 'Lightning Bolt'], wait);

		expect(events).toEqual(['wait', 'get Counterspell', 'wait', 'get Lightning Bolt']);
	});
});
