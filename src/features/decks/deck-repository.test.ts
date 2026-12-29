import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDeckRepository, type DeckRepository } from './deck-repository';
import type { DeckCard } from './deck.types';
import { createSampleDeckInput, SAMPLE_DECK_CARDS, SAMPLE_DECK_NAME } from './fixtures/sample-deck';

const solRing: DeckCard = {
	scryfallId: 'sol-ring-id',
	oracleId: 'sol-ring-oracle',
	name: 'Sol Ring',
	quantity: 1,
	section: 'main',
	card: { name: 'Sol Ring', layout: 'normal', frame: '2015' },
};

let dbCounter = 0;
let repo: DeckRepository;

beforeEach(() => {
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(new Date('2026-01-01T00:00:00.000Z'));
	dbCounter += 1;
	repo = createDeckRepository(`test-decks-${dbCounter}`);
});

afterEach(() => {
	vi.useRealTimers();
	repo.close();
});

describe('deck repository', () => {
	it('creates a deck with an id and timestamps and reads it back', async () => {
		const deck = await repo.createDeck({ name: 'Kefka', cards: [solRing] });

		expect(deck.id).toMatch(/^[0-9a-f-]{36}$/);
		expect(deck).toMatchObject({
			name: 'Kefka',
			cards: [solRing],
			createdAt: '2026-01-01T00:00:00.000Z',
			updatedAt: '2026-01-01T00:00:00.000Z',
		});
		await expect(repo.getDeck(deck.id)).resolves.toEqual(deck);
	});

	it('returns undefined for an unknown id', async () => {
		await expect(repo.getDeck('missing')).resolves.toBeUndefined();
	});

	it('lists decks with the most recently updated first', async () => {
		const first = await repo.createDeck({ name: 'First', cards: [] });
		vi.setSystemTime(new Date('2026-01-02T00:00:00.000Z'));
		const second = await repo.createDeck({ name: 'Second', cards: [] });
		vi.setSystemTime(new Date('2026-01-03T00:00:00.000Z'));
		await repo.updateDeck(first.id, { name: 'First renamed' });

		const decks = await repo.listDecks();

		expect(decks.map((deck) => deck.name)).toEqual(['First renamed', 'Second']);
		expect(decks[1].id).toBe(second.id);
	});

	it('updates fields and bumps updatedAt but keeps createdAt', async () => {
		const deck = await repo.createDeck({ name: 'Old', cards: [] });
		vi.setSystemTime(new Date('2026-02-01T00:00:00.000Z'));

		const updated = await repo.updateDeck(deck.id, { cards: [solRing] });

		expect(updated).toEqual({ ...deck, cards: [solRing], updatedAt: '2026-02-01T00:00:00.000Z' });
		await expect(repo.getDeck(deck.id)).resolves.toEqual(updated);
	});

	it('returns undefined when updating an unknown deck', async () => {
		await expect(repo.updateDeck('missing', { name: 'x' })).resolves.toBeUndefined();
		await expect(repo.listDecks()).resolves.toEqual([]);
	});

	it('deletes a deck', async () => {
		const deck = await repo.createDeck({ name: 'Gone', cards: [] });

		await repo.deleteDeck(deck.id);

		await expect(repo.getDeck(deck.id)).resolves.toBeUndefined();
	});

	it('removes a deleted deck from the list and keeps the others', async () => {
		const kept = await repo.createDeck({ name: 'Kept', cards: [solRing] });
		const gone = await repo.createDeck({ name: 'Gone', cards: [] });

		await repo.deleteDeck(gone.id);

		await expect(repo.listDecks()).resolves.toEqual([kept]);
	});

	it('does not throw when deleting an unknown deck', async () => {
		const deck = await repo.createDeck({ name: 'Kept', cards: [] });

		await expect(repo.deleteDeck('missing')).resolves.toBeUndefined();
		await expect(repo.listDecks()).resolves.toEqual([deck]);
	});
});

describe('renameDeck', () => {
	it('changes only the name and updatedAt', async () => {
		const deck = await repo.createDeck({ name: 'Old name', cards: [solRing] });
		vi.setSystemTime(new Date('2026-03-01T00:00:00.000Z'));

		const renamed = await repo.renameDeck(deck.id, 'New name');

		expect(renamed).toEqual({ ...deck, name: 'New name', updatedAt: '2026-03-01T00:00:00.000Z' });
		expect(renamed?.cards).toEqual([solRing]);
		expect(renamed?.createdAt).toBe(deck.createdAt);
		await expect(repo.getDeck(deck.id)).resolves.toEqual(renamed);
	});

	it('returns undefined for an unknown deck and creates nothing', async () => {
		await expect(repo.renameDeck('missing', 'Name')).resolves.toBeUndefined();
		await expect(repo.listDecks()).resolves.toEqual([]);
	});
});

describe('deck repository reads (sample deck)', () => {
	it('lists nothing on an empty database', async () => {
		await expect(repo.listDecks()).resolves.toEqual([]);
	});

	it('lists seeded decks with the most recently updated first', async () => {
		const older = await repo.createDeck(createSampleDeckInput());
		vi.setSystemTime(new Date('2026-01-05T00:00:00.000Z'));
		const newer = await repo.createDeck({ ...createSampleDeckInput(), name: 'Second sample' });

		const decks = await repo.listDecks();

		expect(decks.map((deck) => deck.id)).toEqual([newer.id, older.id]);
		expect(decks.map((deck) => deck.updatedAt)).toEqual(['2026-01-05T00:00:00.000Z', '2026-01-01T00:00:00.000Z']);
	});

	it('gets the full sample deck by id with its cards intact', async () => {
		const created = await repo.createDeck(createSampleDeckInput());

		const deck = await repo.getDeck(created.id);

		expect(deck).toEqual(created);
		expect(deck?.name).toBe(SAMPLE_DECK_NAME);
		expect(deck?.cards).toEqual(SAMPLE_DECK_CARDS);
		expect(deck?.cards.find((card) => card.section === 'commander')?.card.card_faces).toHaveLength(2);
	});

	it('returns undefined for an unknown id even when decks exist', async () => {
		await repo.createDeck(createSampleDeckInput());

		await expect(repo.getDeck('not-a-deck')).resolves.toBeUndefined();
	});
});
