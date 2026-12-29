import { describe, expect, it, vi } from 'vitest';
import { HttpError, type HttpClient } from '@/core/api/http.client';
import type { ScryfallCard, ScryfallImageUris, ScryfallList } from '@/core/api/scryfall.types';
import { findFuzzySuggestion, getCardImageUrl, searchCards } from './search-cards';

function imageUris(normal: string): ScryfallImageUris {
	return { small: '', normal, large: '', png: '', art_crop: '', border_crop: '' };
}

function card(name: string, overrides: Partial<ScryfallCard> = {}): ScryfallCard {
	return {
		id: `id-${name}`,
		name,
		frame: '2015',
		layout: 'normal',
		image_uris: imageUris(`https://img/${name}.jpg`),
		...overrides,
	};
}

function list(data: ScryfallCard[], overrides: Partial<ScryfallList<ScryfallCard>> = {}): ScryfallList<ScryfallCard> {
	return { object: 'list', data, has_more: false, total_cards: data.length, ...overrides };
}

type GetOptions = { query?: Record<string, unknown>; signal?: AbortSignal };

function fakeApi(get: (path: string, options?: GetOptions) => Promise<unknown>) {
	return { get: vi.fn(get) } as unknown as HttpClient;
}

describe('searchCards', () => {
	it('requests /cards/search with the trimmed query and page', async () => {
		const api = fakeApi(async () => list([card('Goblin Guide')], { has_more: true, total_cards: 300 }));

		const result = await searchCards(api, { query: '  t:goblin c:red ', page: 2 });

		expect(api.get).toHaveBeenCalledWith('/cards/search', {
			query: { q: 't:goblin c:red', page: 2 },
			signal: undefined,
		});
		expect(result).toEqual({ cards: [card('Goblin Guide')], totalCards: 300, hasMore: true });
	});

	it('forwards the abort signal', async () => {
		const api = fakeApi(async () => list([]));
		const controller = new AbortController();

		await searchCards(api, { query: 'sol ring', page: 1 }, controller.signal);

		expect(api.get).toHaveBeenCalledWith('/cards/search', {
			query: { q: 'sol ring', page: 1 },
			signal: controller.signal,
		});
	});

	it('returns an empty result without a request for a blank query', async () => {
		const api = fakeApi(async () => list([card('Unexpected')]));

		const result = await searchCards(api, { query: '   ', page: 1 });

		expect(api.get).not.toHaveBeenCalled();
		expect(result).toEqual({ cards: [], totalCards: 0, hasMore: false });
	});

	it('returns an empty result when Scryfall answers 404 for no matches', async () => {
		const api = fakeApi(async () => {
			throw new HttpError(404, { object: 'error', status: 404, code: 'not_found', details: 'No cards found' }, 'u');
		});

		const result = await searchCards(api, { query: 'zzzzqqq', page: 1 });

		expect(result).toEqual({ cards: [], totalCards: 0, hasMore: false });
	});

	it('rethrows other errors', async () => {
		const api = fakeApi(async () => {
			throw new HttpError(400, null, 'u');
		});

		await expect(searchCards(api, { query: 'c:', page: 1 })).rejects.toBeInstanceOf(HttpError);
	});

	it('collapses whitespace in the query', async () => {
		const api = fakeApi(async () => list([]));

		await searchCards(api, { query: ' sol \t  ring ', page: 1 });

		expect(api.get).toHaveBeenCalledWith('/cards/search', { query: { q: 'sol ring', page: 1 }, signal: undefined });
	});

	it('sends sort and unique mode as request params', async () => {
		const api = fakeApi(async () => list([]));

		await searchCards(api, { query: 'goblin c:r', page: 1, sort: 'released', unique: 'art' });

		expect(api.get).toHaveBeenCalledWith('/cards/search', {
			query: { q: 'goblin c:r', page: 1, order: 'released', dir: 'desc', unique: 'art' },
			signal: undefined,
		});
	});

	it('sends an explicit sort direction', async () => {
		const api = fakeApi(async () => list([]));

		await searchCards(api, { query: 'elf', page: 1, sort: 'name', direction: 'desc' });

		expect(api.get).toHaveBeenCalledWith('/cards/search', {
			query: { q: 'elf', page: 1, order: 'name', dir: 'desc' },
			signal: undefined,
		});
	});

	it('leaves the auto direction out of the request', async () => {
		const api = fakeApi(async () => list([]));

		await searchCards(api, { query: 'elf', page: 1, sort: 'cmc', direction: 'auto' });

		expect(api.get).toHaveBeenCalledWith('/cards/search', {
			query: { q: 'elf', page: 1, order: 'cmc' },
			signal: undefined,
		});
	});

	it('leaves the default unique mode out of the request', async () => {
		const api = fakeApi(async () => list([]));

		await searchCards(api, { query: 'elf', page: 1, sort: 'edhrec', unique: 'cards' });

		expect(api.get).toHaveBeenCalledWith('/cards/search', {
			query: { q: 'elf', page: 1, order: 'edhrec' },
			signal: undefined,
		});
	});

	it('falls back to the page length when total_cards is missing', async () => {
		const api = fakeApi(async () => list([card('A'), card('B')], { total_cards: undefined }));

		const result = await searchCards(api, { query: 'a', page: 1 });

		expect(result.totalCards).toBe(2);
	});
});

describe('findFuzzySuggestion', () => {
	function notFound(status: number) {
		return new HttpError(status, { object: 'error', status, code: 'not_found', details: 'No match' }, 'u');
	}

	it('asks /cards/named for a fuzzy match and returns its name', async () => {
		const api = fakeApi(async () => card('Lightning Bolt'));
		const controller = new AbortController();

		const suggestion = await findFuzzySuggestion(api, '  ligtning   bolt ', controller.signal);

		expect(api.get).toHaveBeenCalledWith('/cards/named', {
			query: { fuzzy: 'ligtning bolt' },
			signal: controller.signal,
		});
		expect(suggestion).toBe('Lightning Bolt');
	});

	it('returns null when there is no match or the match is ambiguous', async () => {
		for (const status of [404, 400]) {
			const api = fakeApi(async () => {
				throw notFound(status);
			});
			await expect(findFuzzySuggestion(api, 'zzzzqqq')).resolves.toBeNull();
		}
	});

	it('skips the request for blank text or Scryfall syntax', async () => {
		const api = fakeApi(async () => card('Unexpected'));

		for (const text of ['  ', 't:goblin', 'mv<=2', '"bolt"']) {
			await expect(findFuzzySuggestion(api, text)).resolves.toBeNull();
		}
		expect(api.get).not.toHaveBeenCalled();
	});

	it('returns null when the match is what the user already typed', async () => {
		const api = fakeApi(async () => card('Lightning Bolt'));

		await expect(findFuzzySuggestion(api, 'lightning bolt')).resolves.toBeNull();
	});

	it('rethrows other errors so the caller can tell aborts apart', async () => {
		const api = fakeApi(async () => {
			throw new HttpError(500, null, 'u');
		});

		await expect(findFuzzySuggestion(api, 'bolt')).rejects.toBeInstanceOf(HttpError);
	});
});

describe('getCardImageUrl', () => {
	it('uses the normal image of a single-faced card', () => {
		expect(getCardImageUrl(card('Sol Ring'))).toBe('https://img/Sol Ring.jpg');
	});

	it('uses the front face image of a double-faced card', () => {
		const dfc = card('Delver of Secrets', {
			layout: 'transform',
			image_uris: undefined,
			card_faces: [
				{ name: 'Delver of Secrets', image_uris: imageUris('https://img/front.jpg') },
				{ name: 'Insectile Aberration', image_uris: imageUris('https://img/back.jpg') },
			],
		});

		expect(getCardImageUrl(dfc)).toBe('https://img/front.jpg');
	});

	it('returns undefined when the card has no image', () => {
		expect(getCardImageUrl(card('Blank', { image_uris: undefined }))).toBeUndefined();
	});
});
