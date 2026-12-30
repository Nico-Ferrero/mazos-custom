import type { HttpClient } from '@/core/api/http.client';
import type { RequestSpacer } from '@/core/api/request-spacer';
import type { ScryfallCollection } from '@/core/api/scryfall.types';
import { COLLECTION_BATCH_SIZE, toDeckCardSnapshot } from '@/features/deck-import/resolve-cards';
import type { Deck, DeckCard, DeckCardSnapshot } from './deck.types';

// Decks saved before the snapshot carried rules text, stats and printing details (needed by the
// Full art style) are completed in the background, once, when they are opened.

export function needsSnapshotBackfill({ card }: DeckCard): boolean {
	if (card.rarity === undefined) return true;
	return card.oracle_text === undefined && !card.card_faces?.some((face) => face.oracle_text !== undefined);
}

export interface BackfillOptions {
	api: HttpClient;
	space: RequestSpacer;
	signal?: AbortSignal;
	// Persists the fresh snapshots (by printing id), e.g. deckRepository.refreshCardSnapshots.
	save: (deckId: string, snapshots: Map<string, DeckCardSnapshot>) => Promise<Deck | undefined>;
}

// Resolves to the saved deck, or undefined when nothing needed (or could be) updated.
export async function backfillDeckSnapshots(
	deck: Deck,
	{ api, space, signal = new AbortController().signal, save }: BackfillOptions,
): Promise<Deck | undefined> {
	const ids = [...new Set(deck.cards.filter(needsSnapshotBackfill).map((card) => card.scryfallId))];
	if (ids.length === 0) return undefined;

	const snapshots = new Map<string, DeckCardSnapshot>();
	for (let start = 0; start < ids.length; start += COLLECTION_BATCH_SIZE) {
		const identifiers = ids.slice(start, start + COLLECTION_BATCH_SIZE).map((id) => ({ id }));
		await space(signal);
		const response = await api.post<ScryfallCollection>('/cards/collection', { identifiers }, { signal });
		for (const card of response.data) snapshots.set(card.id, toDeckCardSnapshot(card));
	}
	if (snapshots.size === 0) return undefined;
	signal.throwIfAborted();
	return save(deck.id, snapshots);
}
