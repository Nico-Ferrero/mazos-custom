import { describe, expect, it, vi } from 'vitest';
import type { HttpClient } from '@/core/api/http.client';
import type { ScryfallCard, ScryfallCardIdentifier, ScryfallCollection } from '@/core/api/scryfall.types';
import { toDeckCardSnapshot } from '@/features/deck-import/resolve-cards';
import type { Deck, DeckCard } from './deck.types';
import { backfillDeckSnapshots, needsSnapshotBackfill } from './snapshot-backfill';

function scryfallCard(id: string, overrides: Partial<ScryfallCard> = {}): ScryfallCard {
	return {
		id,
		name: `Card ${id}`,
		frame: '2015',
		layout: 'normal',
		oracle_text: `Rules of ${id}.`,
		rarity: 'rare',
		colors: ['G'],
		...overrides,
	};
}

// A card saved before the rules fields were part of the snapshot.
function legacyCard(id: string, overrides: Partial<DeckCard> = {}): DeckCard {
	return {
		scryfallId: id,
		name: `Card ${id}`,
		quantity: 1,
		section: 'main',
		card: { name: `Card ${id}`, layout: 'normal', frame: '2015' },
		...overrides,
	};
}

function currentCard(id: string): DeckCard {
	return { ...legacyCard(id), card: toDeckCardSnapshot(scryfallCard(id)) };
}

function deckOf(cards: DeckCard[]): Deck {
	return { id: 'deck', name: 'Deck', createdAt: '2026-01-01', updatedAt: '2026-01-01', cards };
}

type PostBody = { identifiers: Array<{ id: string }> };

function fakeApi(missing: string[] = []) {
	const post = vi.fn(async (_path: string, body: PostBody, _options?: { signal?: AbortSignal }) => {
		const found = body.identifiers.filter(({ id }) => !missing.includes(id));
		const notFound: ScryfallCardIdentifier[] = body.identifiers.filter(({ id }) => missing.includes(id));
		const response: ScryfallCollection = { object: 'list', data: found.map(({ id }) => scryfallCard(id)), not_found: notFound };
		return response;
	});
	return { api: { post } as unknown as HttpClient, post };
}

const noWait = vi.fn(async (_signal: AbortSignal) => undefined);

describe('needsSnapshotBackfill', () => {
	it('flags snapshots saved before rarity and rules text were stored', () => {
		expect(needsSnapshotBackfill(legacyCard('a'))).toBe(true);
		expect(needsSnapshotBackfill(currentCard('a'))).toBe(false);
	});

	it('accepts rules text that lives on the faces', () => {
		const faces = legacyCard('dfc', {
			card: { name: 'A // B', layout: 'transform', frame: '2015', rarity: 'rare', card_faces: [{ name: 'A', oracle_text: 'x' }] },
		});
		expect(needsSnapshotBackfill(faces)).toBe(false);
	});
});

describe('backfillDeckSnapshots', () => {
	it('does nothing when every snapshot is current', async () => {
		const { api, post } = fakeApi();
		const save = vi.fn();

		const result = await backfillDeckSnapshots(deckOf([currentCard('a')]), { api, space: noWait, save });

		expect(result).toBeUndefined();
		expect(post).not.toHaveBeenCalled();
		expect(save).not.toHaveBeenCalled();
	});

	it('fetches each outdated printing once, by id, and saves the deck once', async () => {
		const { api, post } = fakeApi();
		const deck = deckOf([legacyCard('a', { customName: 'Mine' }), legacyCard('a', { section: 'sideboard' }), currentCard('b'), legacyCard('c')]);
		const saved = deckOf([]);
		const save = vi.fn(async () => saved);

		const result = await backfillDeckSnapshots(deck, { api, space: noWait, save });

		expect(post).toHaveBeenCalledTimes(1);
		expect(post.mock.calls[0][0]).toBe('/cards/collection');
		expect(post.mock.calls[0][1]).toEqual({ identifiers: [{ id: 'a' }, { id: 'c' }] });
		expect(save).toHaveBeenCalledTimes(1);
		const [deckId, snapshots] = save.mock.calls[0] as unknown as [string, Map<string, unknown>];
		expect(deckId).toBe('deck');
		expect([...snapshots.keys()]).toEqual(['a', 'c']);
		expect(snapshots.get('a')).toEqual(toDeckCardSnapshot(scryfallCard('a')));
		expect(result).toBe(saved);
	});

	it('splits the lookups into spaced batches of 75', async () => {
		const { api, post } = fakeApi();
		const cards = Array.from({ length: 160 }, (_, index) => legacyCard(`id-${index}`));
		const space = vi.fn(async (_signal: AbortSignal) => undefined);

		await backfillDeckSnapshots(deckOf(cards), { api, space, save: vi.fn(async () => undefined) });

		expect(post.mock.calls.map(([, body]) => body.identifiers.length)).toEqual([75, 75, 10]);
		expect(space).toHaveBeenCalledTimes(3);
	});

	it('skips printings Scryfall no longer knows, and saves nothing when none was found', async () => {
		const { api } = fakeApi(['gone']);
		const save = vi.fn(async () => undefined);

		await backfillDeckSnapshots(deckOf([legacyCard('gone')]), { api, space: noWait, save });

		expect(save).not.toHaveBeenCalled();
	});

	it('stops when aborted', async () => {
		const { api, post } = fakeApi();
		const controller = new AbortController();
		controller.abort(new Error('stop'));
		const space = vi.fn(async (signal: AbortSignal) => signal.throwIfAborted());

		await expect(
			backfillDeckSnapshots(deckOf([legacyCard('a')]), { api, space, signal: controller.signal, save: vi.fn() }),
		).rejects.toThrow('stop');
		expect(post).not.toHaveBeenCalled();
	});
});
