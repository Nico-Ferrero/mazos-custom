import 'fake-indexeddb/auto';
import { openDB } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDeckRepository, type DeckRepository } from './deck-repository';
import type { DeckCard } from './deck.types';

function card(name: string, overrides: Partial<DeckCard> = {}): DeckCard {
	return {
		scryfallId: `${name}-id`,
		name,
		quantity: 1,
		section: 'main',
		card: { name, layout: 'normal', frame: '2015' },
		...overrides,
	};
}

const solRing = card('sol-ring');
const counterspell = card('counterspell');
const crop = { x: 0.25, y: -0.5, zoom: 1.5 };

function imageBlob(text = 'image') {
	return new Blob([text], { type: 'image/png' });
}

let dbCounter = 0;
let dbName: string;
let repo: DeckRepository;

beforeEach(() => {
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(new Date('2026-01-01T00:00:00.000Z'));
	dbCounter += 1;
	dbName = `test-custom-${dbCounter}`;
	repo = createDeckRepository(dbName);
});

afterEach(() => {
	vi.useRealTimers();
	repo.close();
});

describe('database upgrade', () => {
	it('upgrades a version 1 database without losing its decks', async () => {
		const v1 = await openDB(dbName, 1, {
			upgrade(database) {
				const store = database.createObjectStore('decks', { keyPath: 'id' });
				store.createIndex('by-updatedAt', 'updatedAt');
			},
		});
		const saved = {
			id: 'old-deck',
			name: 'Old deck',
			createdAt: '2025-01-01T00:00:00.000Z',
			updatedAt: '2025-01-01T00:00:00.000Z',
			cards: [solRing],
		};
		await v1.add('decks', saved);
		v1.close();

		await expect(repo.getDeck('old-deck')).resolves.toEqual(saved);
		await expect(repo.listDecks()).resolves.toEqual([saved]);
		const artworkId = await repo.saveArtwork(imageBlob(), { width: 10, height: 20 });
		await expect(repo.getArtwork(artworkId)).resolves.toMatchObject({ id: artworkId, width: 10, height: 20 });
	});
});

describe('artworks', () => {
	it('saves an artwork and reads its blob back', async () => {
		const id = await repo.saveArtwork(imageBlob('pixels'), { width: 800, height: 600 });

		const artwork = await repo.getArtwork(id);

		expect(id).toMatch(/^[0-9a-f-]{36}$/);
		expect(artwork).toMatchObject({ id, width: 800, height: 600, createdAt: '2026-01-01T00:00:00.000Z' });
		await expect(artwork?.blob.text()).resolves.toBe('pixels');
		expect(artwork?.blob.type).toBe('image/png');
	});

	it('returns undefined for an unknown artwork and deletes artworks', async () => {
		const id = await repo.saveArtwork(imageBlob(), { width: 1, height: 1 });

		await repo.deleteArtwork(id);

		await expect(repo.getArtwork(id)).resolves.toBeUndefined();
		await expect(repo.getArtwork('missing')).resolves.toBeUndefined();
	});
});

describe('updateDeckCard', () => {
	it('sets a custom name and artwork on one card only', async () => {
		const deck = await repo.createDeck({ name: 'Deck', cards: [solRing, counterspell] });
		const artworkId = await repo.saveArtwork(imageBlob(), { width: 1, height: 1 });
		vi.setSystemTime(new Date('2026-02-01T00:00:00.000Z'));

		const updated = await repo.updateDeckCard(deck.id, 'main-sol-ring-id', {
			customName: 'Ring of the Sun',
			custom: { artworkId, crop },
		});

		expect(updated?.updatedAt).toBe('2026-02-01T00:00:00.000Z');
		expect(updated?.cards).toEqual([{ ...solRing, customName: 'Ring of the Sun', custom: { artworkId, crop } }, counterspell]);
		await expect(repo.getDeck(deck.id)).resolves.toEqual(updated);
	});

	it('removes fields patched with null and keeps the rest', async () => {
		const deck = await repo.createDeck({ name: 'Deck', cards: [{ ...solRing, customName: 'Ring' }] });

		const updated = await repo.updateDeckCard(deck.id, 'main-sol-ring-id', { customName: null });

		expect(updated?.cards[0]).toEqual(solRing);
		expect(updated?.cards[0]).not.toHaveProperty('customName');
	});

	it('stores custom subtypes, including an empty value that clears them', async () => {
		const deck = await repo.createDeck({ name: 'Deck', cards: [solRing, counterspell] });

		await repo.updateDeckCard(deck.id, 'main-sol-ring-id', { customSubtypes: '' });
		const updated = await repo.updateDeckCard(deck.id, 'main-counterspell-id', { customSubtypes: 'Jedi' });

		expect(updated?.cards).toEqual([
			{ ...solRing, customSubtypes: '' },
			{ ...counterspell, customSubtypes: 'Jedi' },
		]);
		const cleared = await repo.updateDeckCard(deck.id, 'main-counterspell-id', { customSubtypes: null });
		expect(cleared?.cards[1]).not.toHaveProperty('customSubtypes');
	});

	it('deletes the previous artwork when it is replaced and no other card uses it', async () => {
		const first = await repo.saveArtwork(imageBlob('first'), { width: 1, height: 1 });
		const second = await repo.saveArtwork(imageBlob('second'), { width: 1, height: 1 });
		const deck = await repo.createDeck({ name: 'Deck', cards: [{ ...solRing, custom: { artworkId: first, crop } }] });

		await repo.updateDeckCard(deck.id, 'main-sol-ring-id', { custom: { artworkId: second, crop } });

		await expect(repo.getArtwork(first)).resolves.toBeUndefined();
		await expect(repo.getArtwork(second)).resolves.toBeDefined();
	});

	it('keeps an artwork another card still references', async () => {
		const shared = await repo.saveArtwork(imageBlob(), { width: 1, height: 1 });
		const custom = { artworkId: shared, crop };
		const deck = await repo.createDeck({ name: 'Deck', cards: [{ ...solRing, custom }] });
		await repo.createDeck({ name: 'Other', cards: [{ ...counterspell, custom }] });

		await repo.updateDeckCard(deck.id, 'main-sol-ring-id', { custom: null });

		await expect(repo.getArtwork(shared)).resolves.toBeDefined();
	});

	it('returns undefined for an unknown deck or card', async () => {
		const deck = await repo.createDeck({ name: 'Deck', cards: [solRing] });

		await expect(repo.updateDeckCard('missing', 'main-sol-ring-id', { customName: 'x' })).resolves.toBeUndefined();
		await expect(repo.updateDeckCard(deck.id, 'sideboard-sol-ring-id', { customName: 'x' })).resolves.toBeUndefined();
		await expect(repo.getDeck(deck.id)).resolves.toEqual(deck);
	});
});

describe('resetDeckCard', () => {
	it('removes the customization and deletes the orphaned artwork', async () => {
		const artworkId = await repo.saveArtwork(imageBlob(), { width: 1, height: 1 });
		const deck = await repo.createDeck({
			name: 'Deck',
			cards: [{ ...solRing, customName: 'Ring', customSubtypes: 'Relic', custom: { artworkId, crop } }, counterspell],
		});

		const reset = await repo.resetDeckCard(deck.id, 'main-sol-ring-id');

		expect(reset?.cards).toEqual([solRing, counterspell]);
		await expect(repo.getArtwork(artworkId)).resolves.toBeUndefined();
	});

	it('also clears the chosen style and the card art crop', async () => {
		const deck = await repo.createDeck({ name: 'Deck', cards: [{ ...solRing, style: 'fullart', cardArtCrop: crop }] });

		const reset = await repo.resetDeckCard(deck.id, 'main-sol-ring-id');

		expect(reset?.cards).toEqual([solRing]);
	});
});

describe('card style', () => {
	it('stores and clears the style and the card art crop', async () => {
		const deck = await repo.createDeck({ name: 'Deck', cards: [solRing] });

		const updated = await repo.updateDeckCard(deck.id, 'main-sol-ring-id', { style: 'fullart', cardArtCrop: crop });
		expect(updated?.cards[0]).toEqual({ ...solRing, style: 'fullart', cardArtCrop: crop });

		const cleared = await repo.updateDeckCard(deck.id, 'main-sol-ring-id', { style: null, cardArtCrop: null });
		expect(cleared?.cards[0]).toEqual(solRing);
	});
});

describe('refreshCardSnapshots', () => {
	it('replaces the snapshot of matching printings, keeping customizations and updatedAt', async () => {
		const deck = await repo.createDeck({
			name: 'Deck',
			cards: [{ ...solRing, customName: 'Ring' }, { ...solRing, section: 'sideboard' }, counterspell],
		});
		const fresh = { ...solRing.card, oracle_text: '{T}: Add {C}{C}.', rarity: 'uncommon' as const };
		vi.setSystemTime(new Date('2026-03-01T00:00:00.000Z'));

		const updated = await repo.refreshCardSnapshots(deck.id, new Map([['sol-ring-id', fresh]]));

		expect(updated?.cards).toEqual([
			{ ...solRing, customName: 'Ring', card: fresh },
			{ ...solRing, section: 'sideboard', card: fresh },
			counterspell,
		]);
		expect(updated?.updatedAt).toBe(deck.updatedAt);
		await expect(repo.getDeck(deck.id)).resolves.toEqual(updated);
	});

	it('returns undefined for an unknown deck', async () => {
		await expect(repo.refreshCardSnapshots('missing', new Map())).resolves.toBeUndefined();
	});
});

describe('deleteDeck', () => {
	it('deletes artworks only that deck used', async () => {
		const own = await repo.saveArtwork(imageBlob(), { width: 1, height: 1 });
		const shared = await repo.saveArtwork(imageBlob(), { width: 1, height: 1 });
		const deck = await repo.createDeck({
			name: 'Deck',
			cards: [
				{ ...solRing, custom: { artworkId: own, crop } },
				{ ...counterspell, custom: { artworkId: shared, crop } },
			],
		});
		await repo.createDeck({ name: 'Other', cards: [{ ...counterspell, custom: { artworkId: shared, crop } }] });

		await repo.deleteDeck(deck.id);

		await expect(repo.getArtwork(own)).resolves.toBeUndefined();
		await expect(repo.getArtwork(shared)).resolves.toBeDefined();
	});
});
