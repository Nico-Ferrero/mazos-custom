import { describe, expect, it } from 'vitest';
import type { ScryfallImageUris } from '@/core/api/scryfall.types';
import type { DeckCard } from '@/features/decks/deck.types';
import { buildPrintList, countPrintCards } from './print-list';

function images(name: string): ScryfallImageUris {
	return {
		small: `https://img/${name}-small.jpg`,
		normal: `https://img/${name}-normal.jpg`,
		large: `https://img/${name}-large.jpg`,
		png: `https://img/${name}.png`,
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
		card: { name, layout: 'normal', frame: '2015', type_line: 'Instant', image_uris: images(name) },
		...overrides,
	};
}

const DEFAULTS = { skipBasicLands: false, includeSideboard: false, quality: 'standard' } as const;

describe('buildPrintList', () => {
	it('expands quantities into one entry per copy', () => {
		const list = buildPrintList([deckCard('island', { quantity: 2 })], DEFAULTS);
		expect(list.map((item) => item.name)).toEqual(['island', 'island']);
	});

	it('orders commander first, then main, then sideboard when included', () => {
		const cards = [
			deckCard('side', { section: 'sideboard' }),
			deckCard('bolt'),
			deckCard('kefka', { section: 'commander' }),
		];
		expect(buildPrintList(cards, DEFAULTS).map((item) => item.name)).toEqual(['kefka', 'bolt']);
		expect(buildPrintList(cards, { ...DEFAULTS, includeSideboard: true }).map((item) => item.name)).toEqual([
			'kefka',
			'bolt',
			'side',
		]);
	});

	it('skips basic lands only when asked', () => {
		const island = deckCard('Island', {
			quantity: 3,
			card: { name: 'Island', layout: 'normal', frame: '2015', type_line: 'Basic Land — Island', image_uris: images('island') },
		});
		const snowIsland = deckCard('Snow-Covered Island', {
			card: { name: 'Snow-Covered Island', layout: 'normal', frame: '2015', type_line: 'Basic Snow Land — Island', image_uris: images('snow') },
		});
		const cards = [island, snowIsland, deckCard('bolt')];
		expect(buildPrintList(cards, DEFAULTS)).toHaveLength(5);
		expect(buildPrintList(cards, { ...DEFAULTS, skipBasicLands: true }).map((item) => item.name)).toEqual(['bolt']);
	});

	it('uses the large JPEG by default and the PNG in high quality', () => {
		const [standard] = buildPrintList([deckCard('bolt')], DEFAULTS);
		const [high] = buildPrintList([deckCard('bolt')], { ...DEFAULTS, quality: 'high' });
		expect(standard.source).toEqual({ kind: 'image', url: 'https://img/bolt-large.jpg', format: 'jpg' });
		expect(high.source).toEqual({ kind: 'image', url: 'https://img/bolt.png', format: 'png' });
	});

	it('prints each face of a double-faced card as its own card', () => {
		const dfc = deckCard('Delver', {
			quantity: 2,
			card: {
				name: 'Delver of Secrets // Insectile Aberration',
				layout: 'transform', frame: '2015',
				card_faces: [
					{ name: 'Delver of Secrets', image_uris: images('delver-front') },
					{ name: 'Insectile Aberration', image_uris: images('delver-back') },
				],
			},
		});
		const list = buildPrintList([dfc], DEFAULTS);
		expect(list.map((item) => item.name)).toEqual([
			'Delver of Secrets',
			'Insectile Aberration',
			'Delver of Secrets',
			'Insectile Aberration',
		]);
		expect(list[1].source).toEqual({ kind: 'image', url: 'https://img/delver-back-large.jpg', format: 'jpg' });
	});

	it('marks customized cards to be rendered, with their custom name', () => {
		const custom = deckCard('bolt', { quantity: 2, customName: 'Zap' });
		const list = buildPrintList([custom], DEFAULTS);
		expect(list.map((item) => item.name)).toEqual(['Zap', 'Zap']);
		expect(list[0].source).toEqual({ kind: 'custom', card: custom, format: 'jpg' });
		expect(buildPrintList([custom], { ...DEFAULTS, quality: 'high' })[0].source).toMatchObject({ format: 'png' });
	});

	it('renders customized cards whose only supported style is Full art', () => {
		const walker = deckCard('teferi', { style: 'fullart' });
		walker.card = { ...walker.card, type_line: 'Legendary Planeswalker — Teferi' };
		const fullArtForest = deckCard('forest', { customName: 'Home' });
		fullArtForest.card = { ...fullArtForest.card, full_art: true };

		expect(buildPrintList([walker, fullArtForest], DEFAULTS).map((item) => item.source.kind)).toEqual(['custom', 'custom']);
	});

	it('shares one image key between copies of the same image', () => {
		const list = buildPrintList([deckCard('island', { quantity: 2 }), deckCard('bolt')], DEFAULTS);
		expect(list[0].imageKey).toBe(list[1].imageKey);
		expect(list[0].imageKey).not.toBe(list[2].imageKey);
	});

	it('gives cards without any image a missing source', () => {
		const [item] = buildPrintList([deckCard('blank', { card: { name: 'blank', layout: 'normal', frame: '2015' } })], DEFAULTS);
		expect(item.source).toEqual({ kind: 'missing' });
	});
});

describe('countPrintCards', () => {
	it('counts the printed cards for a set of options', () => {
		const cards = [deckCard('island', { quantity: 4, card: { name: 'Island', layout: 'normal', frame: '2015', type_line: 'Basic Land — Island', image_uris: images('i') } }), deckCard('bolt')];
		expect(countPrintCards(cards, DEFAULTS)).toBe(5);
		expect(countPrintCards(cards, { ...DEFAULTS, skipBasicLands: true })).toBe(1);
	});
});
