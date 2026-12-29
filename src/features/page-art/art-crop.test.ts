import { afterEach, describe, expect, it, vi } from 'vitest';
import type { HttpClient } from '@/core/api/http.client';
import type { ScryfallCard, ScryfallImageUris } from '@/core/api/scryfall.types';
import { fetchArtCrop } from './art-crop';

function images(artCrop: string): ScryfallImageUris {
	return { small: '', normal: '', large: '', png: '', art_crop: artCrop, border_crop: '' };
}

function card(overrides: Partial<ScryfallCard> = {}): ScryfallCard {
	return {
		id: 'sol-ring',
		name: 'Sol Ring',
		artist: 'Mark Tedin',
		frame: '1993',
		layout: 'normal',
		image_uris: images('https://cards.scryfall.io/art_crop/sol-ring.jpg'),
		scryfall_uri: 'https://scryfall.com/card/lea/270/sol-ring',
		...overrides,
	};
}

function fakeApi(get: (path: string, options?: { query?: Record<string, unknown> }) => Promise<unknown>) {
	return { get: vi.fn(get) } as unknown as HttpClient;
}

afterEach(() => {
	vi.restoreAllMocks();
});

describe('fetchArtCrop', () => {
	it('requests the card by exact name and maps its art crop and credit', async () => {
		const api = fakeApi(async () => card());

		const art = await fetchArtCrop(api, 'Sol Ring');

		expect(api.get).toHaveBeenCalledWith('/cards/named', { query: { exact: 'Sol Ring' } });
		expect(art).toEqual({
			name: 'Sol Ring',
			artist: 'Mark Tedin',
			artUrl: 'https://cards.scryfall.io/art_crop/sol-ring.jpg',
			scryfallUri: 'https://scryfall.com/card/lea/270/sol-ring',
		});
	});

	it('uses the front face of double-faced cards', async () => {
		const api = fakeApi(async () =>
			card({
				name: 'Delver of Secrets // Insectile Aberration',
				artist: undefined,
				image_uris: undefined,
				card_faces: [
					{ name: 'Delver of Secrets', artist: 'Matt Stewart', image_uris: images('https://art/front.jpg') },
					{ name: 'Insectile Aberration', artist: 'Matt Stewart', image_uris: images('https://art/back.jpg') },
				],
			}),
		);

		const art = await fetchArtCrop(api, 'Delver of Secrets');

		expect(art).toMatchObject({ name: 'Delver of Secrets', artist: 'Matt Stewart', artUrl: 'https://art/front.jpg' });
	});

	it('returns null and warns when the card cannot be loaded', async () => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		const api = fakeApi(async () => {
			throw new Error('network down');
		});

		expect(await fetchArtCrop(api, 'Sol Ring')).toBeNull();
		expect(warn).toHaveBeenCalled();
	});

	it('returns null when the card has no art crop', async () => {
		vi.spyOn(console, 'warn').mockImplementation(() => {});
		const api = fakeApi(async () => card({ image_uris: undefined }));

		expect(await fetchArtCrop(api, 'Sol Ring')).toBeNull();
	});

	it('falls back to an unknown artist and the Scryfall search page', async () => {
		const api = fakeApi(async () => card({ artist: undefined, scryfall_uri: undefined }));

		expect(await fetchArtCrop(api, 'Sol Ring')).toMatchObject({
			artist: 'Unknown artist',
			scryfallUri: 'https://scryfall.com/search?q=!%22Sol%20Ring%22',
		});
	});
});
