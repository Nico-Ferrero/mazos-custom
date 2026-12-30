import { describe, expect, it } from 'vitest';
import type { ScryfallImageUris } from '@/core/api/scryfall.types';
import type { DeckCard } from './deck.types';
import { getDeckImageTiles } from './deck-images';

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

function deckCard(name: string, overrides: Partial<DeckCard> = {}): DeckCard {
	return {
		scryfallId: `id-${name}`,
		name,
		quantity: 1,
		section: 'main',
		card: { name, layout: 'normal', frame: '2015', image_uris: images(name) },
		...overrides,
	};
}

describe('getDeckImageTiles', () => {
	it('orders tiles commander first, then main, then sideboard', () => {
		const tiles = getDeckImageTiles([
			deckCard('side', { section: 'sideboard' }),
			deckCard('bolt'),
			deckCard('kefka', { section: 'commander' }),
		]);

		expect(tiles.map((tile) => tile.name)).toEqual(['kefka', 'bolt', 'side']);
	});

	it('keeps one tile per deck card with its quantity and a unique key', () => {
		const tiles = getDeckImageTiles([
			deckCard('island', { quantity: 2 }),
			deckCard('island', { quantity: 1, section: 'sideboard' }),
		]);

		expect(tiles.map((tile) => [tile.key, tile.quantity])).toEqual([
			['main-id-island', 2],
			['sideboard-id-island', 1],
		]);
	});

	it('offers the small and normal images with their widths', () => {
		const [tile] = getDeckImageTiles([deckCard('bolt')]);

		expect(tile).toMatchObject({
			scryfallId: 'id-bolt',
			src: 'https://img/bolt-normal.jpg',
			srcSet: 'https://img/bolt-small.jpg 146w, https://img/bolt-normal.jpg 488w',
		});
	});

	it('uses the front face of a double-faced card', () => {
		const [tile] = getDeckImageTiles([
			deckCard('delver', {
				card: {
					name: 'Delver',
					layout: 'transform',
					frame: '2015',
					card_faces: [
						{ name: 'Delver', image_uris: images('front') },
						{ name: 'Aberration', image_uris: images('back') },
					],
				},
			}),
		]);

		expect(tile.src).toBe('https://img/front-normal.jpg');
	});

	it('names a customized card by its custom name and keeps the card to render it', () => {
		const custom = deckCard('sol', { customName: 'Ring of the Sun' });

		const [tile] = getDeckImageTiles([custom]);

		expect(tile.name).toBe('Ring of the Sun');
		expect(tile.card).toBe(custom);
	});

	it('has no image source when the snapshot has none', () => {
		const [tile] = getDeckImageTiles([
			deckCard('blank', { card: { name: 'blank', layout: 'normal', frame: '2015' } }),
		]);

		expect(tile.src).toBeUndefined();
		expect(tile.srcSet).toBeUndefined();
	});
});
