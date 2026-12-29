import { describe, expect, it, vi } from 'vitest';
import { HttpError, type HttpClient } from '@/core/api/http.client';
import type { ScryfallCard, ScryfallImageUris, ScryfallList } from '@/core/api/scryfall.types';
import {
	fetchCard,
	fetchPrints,
	getCardFaces,
	getPrintStartIndex,
	getPrintThumbnailSrcSet,
	getPrintThumbnailUrl,
	parseCardId,
} from './card-details';

const CARD_ID = '4f616706-ec97-4923-bb1e-11a69fbaa1f8';

function images(name: string): ScryfallImageUris {
	return {
		small: `https://img/${name}-small.jpg`,
		normal: `https://img/${name}-normal.jpg`,
		large: `https://img/${name}-large.jpg`,
		png: '',
		art_crop: '',
		border_crop: '',
	};
}

function card(overrides: Partial<ScryfallCard> = {}): ScryfallCard {
	return {
		id: CARD_ID,
		oracle_id: 'oracle-1',
		name: 'Lightning Bolt',
		artist: 'Christopher Moeller',
		frame: '2015',
		layout: 'normal',
		image_uris: images('bolt'),
		mana_cost: '{R}',
		type_line: 'Instant',
		oracle_text: 'Lightning Bolt deals 3 damage to any target.',
		...overrides,
	};
}

function list(data: ScryfallCard[]): ScryfallList<ScryfallCard> {
	return { object: 'list', data, has_more: false, total_cards: data.length };
}

function fakeApi(get: (path: string, options?: { query?: Record<string, unknown> }) => Promise<unknown>) {
	return { get: vi.fn(get) } as unknown as HttpClient;
}

describe('parseCardId', () => {
	it('reads a Scryfall id from the query string', () => {
		expect(parseCardId(`?id=${CARD_ID}`)).toBe(CARD_ID);
	});

	it('normalizes surrounding whitespace and casing', () => {
		expect(parseCardId(`?id=%20${CARD_ID.toUpperCase()}%20`)).toBe(CARD_ID);
	});

	it('returns null when the id is missing or not a Scryfall id', () => {
		expect(parseCardId('')).toBeNull();
		expect(parseCardId('?id=')).toBeNull();
		expect(parseCardId('?id=lightning-bolt')).toBeNull();
		expect(parseCardId('?id=../cards/random')).toBeNull();
	});
});

describe('fetchCard', () => {
	it('requests the card by id and returns it', async () => {
		const api = fakeApi(async () => card());
		const signal = new AbortController().signal;

		const result = await fetchCard(api, CARD_ID, signal);

		expect(api.get).toHaveBeenCalledWith(`/cards/${CARD_ID}`, { signal });
		expect(result?.name).toBe('Lightning Bolt');
	});

	it('encodes the id in the path', async () => {
		const api = fakeApi(async () => card());

		await fetchCard(api, 'a b/c');

		expect(api.get).toHaveBeenCalledWith('/cards/a%20b%2Fc', { signal: undefined });
	});

	it('returns null without a request when the id is empty', async () => {
		const api = fakeApi(async () => card());

		expect(await fetchCard(api, '  ')).toBeNull();
		expect(api.get).not.toHaveBeenCalled();
	});

	it('returns null when Scryfall does not know the card', async () => {
		const api = fakeApi(async () => {
			throw new HttpError(404, { object: 'error' }, 'https://api/cards/x');
		});

		expect(await fetchCard(api, CARD_ID)).toBeNull();
	});

	it('rethrows other failures', async () => {
		const api = fakeApi(async () => {
			throw new HttpError(500, undefined, 'https://api/cards/x');
		});

		await expect(fetchCard(api, CARD_ID)).rejects.toBeInstanceOf(HttpError);
	});
});

describe('fetchPrints', () => {
	it('searches every printing of the card oracle id by release date', async () => {
		const prints = [card({ id: 'old' }), card()];
		const api = fakeApi(async () => list(prints));
		const signal = new AbortController().signal;

		const result = await fetchPrints(api, card(), signal);

		expect(api.get).toHaveBeenCalledWith('/cards/search', {
			query: { q: 'oracleid:oracle-1', unique: 'prints', order: 'released' },
			signal,
		});
		expect(result).toEqual(prints);
	});

	it('returns an empty list when the search has no matches', async () => {
		const api = fakeApi(async () => {
			throw new HttpError(404, undefined, 'https://api/cards/search');
		});

		expect(await fetchPrints(api, card())).toEqual([]);
	});

	it('returns an empty list without a request when the card has no oracle id', async () => {
		const api = fakeApi(async () => list([]));

		expect(await fetchPrints(api, card({ oracle_id: undefined }))).toEqual([]);
		expect(api.get).not.toHaveBeenCalled();
	});

	it('rethrows other failures', async () => {
		const api = fakeApi(async () => {
			throw new Error('network down');
		});

		await expect(fetchPrints(api, card())).rejects.toThrow('network down');
	});
});

describe('getCardFaces', () => {
	it('describes a single-faced card with its own image and text', () => {
		const faces = getCardFaces(card({ power: undefined, flavor_text: 'The sparkmage shrieked.' }));

		expect(faces).toEqual([
			{
				name: 'Lightning Bolt',
				manaCost: '{R}',
				typeLine: 'Instant',
				oracleText: 'Lightning Bolt deals 3 damage to any target.',
				power: undefined,
				toughness: undefined,
				loyalty: undefined,
				flavorText: 'The sparkmage shrieked.',
				artist: 'Christopher Moeller',
				imageUrl: 'https://img/bolt-large.jpg',
			},
		]);
	});

	it('gives each face of a double-faced card its own image', () => {
		const faces = getCardFaces(
			card({
				name: 'Delver of Secrets // Insectile Aberration',
				layout: 'transform',
				image_uris: undefined,
				artist: 'Matt Stewart',
				card_faces: [
					{ name: 'Delver of Secrets', mana_cost: '{U}', power: '1', toughness: '1', image_uris: images('front') },
					{ name: 'Insectile Aberration', mana_cost: '', power: '3', toughness: '2', image_uris: images('back') },
				],
			}),
		);

		expect(faces.map((face) => [face.name, face.imageUrl, face.power, face.artist])).toEqual([
			['Delver of Secrets', 'https://img/front-large.jpg', '1', 'Matt Stewart'],
			['Insectile Aberration', 'https://img/back-large.jpg', '3', 'Matt Stewart'],
		]);
	});

	it('shares the card image between faces printed on the same side', () => {
		const faces = getCardFaces(
			card({
				name: 'Fire // Ice',
				layout: 'split',
				card_faces: [
					{ name: 'Fire', mana_cost: '{1}{R}', oracle_text: 'Fire deals 2 damage.' },
					{ name: 'Ice', mana_cost: '{1}{U}', oracle_text: 'Tap target permanent.', artist: 'Franz Vohwinkel' },
				],
			}),
		);

		expect(faces.map((face) => [face.name, face.imageUrl, face.artist])).toEqual([
			['Fire', 'https://img/bolt-large.jpg', 'Christopher Moeller'],
			['Ice', 'https://img/bolt-large.jpg', 'Franz Vohwinkel'],
		]);
	});
});

describe('getPrintThumbnailUrl', () => {
	it('uses the small image of the card or of its front face', () => {
		expect(getPrintThumbnailUrl(card())).toBe('https://img/bolt-small.jpg');
		expect(
			getPrintThumbnailUrl(card({ image_uris: undefined, card_faces: [{ name: 'Front', image_uris: images('front') }] })),
		).toBe('https://img/front-small.jpg');
		expect(getPrintThumbnailUrl(card({ image_uris: undefined }))).toBeUndefined();
	});
});

describe('getPrintThumbnailSrcSet', () => {
	it('offers the small and normal images by their widths', () => {
		expect(getPrintThumbnailSrcSet(card())).toBe('https://img/bolt-small.jpg 146w, https://img/bolt-normal.jpg 488w');
	});

	it('uses the front face of a multi-faced card', () => {
		const faced = card({ image_uris: undefined, card_faces: [{ name: 'Front', image_uris: images('front') }] });
		expect(getPrintThumbnailSrcSet(faced)).toBe('https://img/front-small.jpg 146w, https://img/front-normal.jpg 488w');
	});

	it('is undefined without images', () => {
		expect(getPrintThumbnailSrcSet(card({ image_uris: undefined }))).toBeUndefined();
	});
});

describe('getPrintStartIndex', () => {
	const prints = ['a', 'b', 'c', 'd', 'e'].map((id) => card({ id }));

	it('starts one slide before the current printing so it shows with context', () => {
		expect(getPrintStartIndex(prints, 'c')).toBe(1);
	});

	it('never goes below the first slide', () => {
		expect(getPrintStartIndex(prints, 'a')).toBe(0);
	});

	it('starts at the first slide when the current printing is not listed', () => {
		expect(getPrintStartIndex(prints, 'zzz')).toBe(0);
		expect(getPrintStartIndex([], 'a')).toBe(0);
	});
});
