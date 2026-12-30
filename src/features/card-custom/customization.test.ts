import { describe, expect, it } from 'vitest';
import type { DeckCard } from '@/features/decks/deck.types';
import {
	fitWithin,
	getBaseImageUrl,
	getCardEditorHref,
	getCustomizationKey,
	isCustomized,
	MAX_ARTWORK_BYTES,
	readCardEditorParams,
	validateArtworkFile,
} from './customization';

const card: DeckCard = {
	scryfallId: 'abc',
	name: 'Sol Ring',
	quantity: 1,
	section: 'main',
	card: {
		name: 'Sol Ring',
		layout: 'normal',
		frame: '2015',
		image_uris: {
			small: 's.jpg',
			normal: 'n.jpg',
			large: 'l.jpg',
			png: 'p.png',
			art_crop: 'a.jpg',
			border_crop: 'b.jpg',
		},
	},
};

describe('isCustomized / getCustomizationKey', () => {
	it('is not customized without a custom name or artwork', () => {
		expect(isCustomized(card)).toBe(false);
		expect(getCustomizationKey(card)).toBeNull();
	});

	it('changes the key whenever the name, artwork or crop changes', () => {
		const named = { ...card, customName: 'Ring of the Sun' };
		const art = { ...named, custom: { artworkId: 'art-1', crop: { x: 0, y: 0, zoom: 1 } } };
		const moved = { ...art, custom: { artworkId: 'art-1', crop: { x: 0.5, y: 0, zoom: 1 } } };

		expect(isCustomized(named)).toBe(true);
		const keys = [named, art, moved].map(getCustomizationKey);
		expect(new Set(keys).size).toBe(3);
		expect(keys.every((key) => key?.startsWith('main-abc|'))).toBe(true);
	});
});

describe('custom subtypes', () => {
	it('counts as a customization, even when they are cleared to nothing', () => {
		expect(isCustomized({ ...card, customSubtypes: 'Relic' })).toBe(true);
		expect(isCustomized({ ...card, customSubtypes: '' })).toBe(true);
	});

	it('changes the key with the subtypes and tells cleared subtypes from original ones', () => {
		const named = { ...card, customName: 'Ring of the Sun' };
		const keys = [named, { ...named, customSubtypes: '' }, { ...named, customSubtypes: 'Relic' }].map(getCustomizationKey);

		expect(new Set(keys).size).toBe(3);
	});
});

describe('card style', () => {
	it('counts choosing Full art, or framing the card’s own art, as a customization', () => {
		expect(isCustomized({ ...card, style: 'fullart' })).toBe(true);
		expect(isCustomized({ ...card, cardArtCrop: { x: 0, y: 0.2, zoom: 1.2 } })).toBe(true);
	});

	it('changes the key with the drawn style and the card art crop', () => {
		const named = { ...card, customName: 'Ring of the Sun' };
		const fullArt = { ...named, style: 'fullart' as const };
		const framed = { ...fullArt, cardArtCrop: { x: 0, y: 0.2, zoom: 1.2 } };
		const keys = [named, fullArt, framed].map(getCustomizationKey);

		expect(new Set(keys).size).toBe(3);
	});

	it('keys a card by the style it is actually drawn in', () => {
		const fullArtPrinting = { ...card, customName: 'X', card: { ...card.card, full_art: true } };

		expect(getCustomizationKey({ ...fullArtPrinting, style: 'original' })).toBe(getCustomizationKey(fullArtPrinting));
		expect(getCustomizationKey(fullArtPrinting)).toContain('|fullart|');
	});
});

describe('getBaseImageUrl', () => {
	it('prefers the full-resolution PNG', () => {
		expect(getBaseImageUrl(card.card)).toBe('p.png');
	});

	it('falls back to the large image and then to nothing', () => {
		expect(getBaseImageUrl({ ...card.card, image_uris: { ...card.card.image_uris!, png: '' } })).toBe('l.jpg');
		expect(getBaseImageUrl({ ...card.card, image_uris: undefined })).toBeUndefined();
	});
});

describe('card editor URL', () => {
	it('builds and reads /card/edit?deck=&card=', () => {
		const href = getCardEditorHref('deck 1', 'main-abc', '/');

		expect(href).toBe('/card/edit?deck=deck+1&card=main-abc');
		expect(readCardEditorParams('?deck=deck+1&card=main-abc')).toEqual({ deckId: 'deck 1', cardKey: 'main-abc' });
	});

	it('honours the site base', () => {
		expect(getCardEditorHref('d', 'k', '/mazos-custom/')).toBe('/mazos-custom/card/edit?deck=d&card=k');
	});

	it('reads nothing when a parameter is missing', () => {
		expect(readCardEditorParams('?deck=d')).toBeNull();
	});
});

describe('validateArtworkFile', () => {
	it('accepts images up to the size limit', () => {
		expect(validateArtworkFile({ type: 'image/jpeg', size: MAX_ARTWORK_BYTES })).toBeNull();
	});

	it('rejects files that are not images or are too large', () => {
		expect(validateArtworkFile({ type: 'application/pdf', size: 10 })).toMatch(/image/);
		expect(validateArtworkFile({ type: 'image/png', size: MAX_ARTWORK_BYTES + 1 })).toMatch(/15 MB/);
	});
});

describe('fitWithin', () => {
	it('keeps images that already fit', () => {
		expect(fitWithin(2000, 1000, 2500)).toEqual({ width: 2000, height: 1000, scaled: false });
	});

	it('scales the longest side down to the limit, keeping the aspect ratio', () => {
		expect(fitWithin(5000, 2500, 2500)).toEqual({ width: 2500, height: 1250, scaled: true });
		expect(fitWithin(1000, 4000, 2500)).toEqual({ width: 625, height: 2500, scaled: true });
	});
});
