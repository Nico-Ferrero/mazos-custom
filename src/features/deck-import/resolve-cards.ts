import type { HttpClient } from '@/core/api/http.client';
import type { RequestSpacer } from '@/core/api/request-spacer';
import type { ScryfallCard, ScryfallCardIdentifier, ScryfallCollection } from '@/core/api/scryfall.types';
import type { DeckCard, DeckCardFaceSnapshot, DeckCardSnapshot } from '@/features/decks/deck.types';
import type { ParsedDeckEntry } from './parse-deck-list';

// Scryfall rejects /cards/collection requests with more than 75 identifiers.
export const COLLECTION_BATCH_SIZE = 75;

export interface ResolveProgress {
	completed: number;
	total: number;
}

export interface ResolveCardsOptions {
	api: HttpClient;
	space: RequestSpacer;
	signal?: AbortSignal;
	onProgress?: (progress: ResolveProgress) => void;
}

export interface ResolvedCards {
	resolved: DeckCard[];
	// Entry names (as typed) that matched no card, without duplicates.
	notFound: string[];
}

function identifierFor({ name, setHint }: ParsedDeckEntry): ScryfallCardIdentifier {
	if (setHint?.collectorNumber) return { set: setHint.set, collector_number: setHint.collectorNumber };
	if (setHint) return { name, set: setHint.set };
	return { name };
}

function keyOf(identifier: ScryfallCardIdentifier): string {
	if ('collector_number' in identifier) return `#${identifier.set}:${identifier.collector_number}`.toLowerCase();
	if ('id' in identifier) return `id:${identifier.id}`;
	return 'set' in identifier ? `${identifier.name}@${identifier.set}`.toLowerCase() : identifier.name.toLowerCase();
}

// Full name plus each face ("A // B" also answers to "A" and "B").
function namesOf(card: ScryfallCard): string[] {
	return [card.name, ...card.name.split(' // ')].map((name) => name.toLowerCase());
}

function indexCards(cards: ScryfallCard[]): Map<string, ScryfallCard> {
	const index = new Map<string, ScryfallCard>();
	for (const card of cards) {
		if (card.set && card.collector_number) {
			index.set(keyOf({ set: card.set, collector_number: card.collector_number }), card);
		}
		for (const name of namesOf(card)) {
			if (card.set) index.set(keyOf({ name, set: card.set }), card);
			if (!index.has(name)) index.set(name, card);
		}
	}
	return index;
}

function chunk<T>(items: T[], size: number): T[][] {
	const chunks: T[][] = [];
	for (let start = 0; start < items.length; start += size) chunks.push(items.slice(start, start + size));
	return chunks;
}

export function toDeckCardSnapshot(card: ScryfallCard): DeckCardSnapshot {
	const snapshot: DeckCardSnapshot = {
		name: card.name,
		layout: card.layout,
		frame: card.frame,
		type_line: card.type_line,
		mana_cost: card.mana_cost,
		image_uris: card.image_uris,
		set: card.set,
		collector_number: card.collector_number,
		artist: card.artist,
		// A single-faced card without rules (a vanilla creature) stores '' so it reads as complete.
		oracle_text: card.oracle_text ?? (card.card_faces ? undefined : ''),
		flavor_text: card.flavor_text,
		power: card.power,
		toughness: card.toughness,
		loyalty: card.loyalty,
		defense: card.defense,
		colors: card.colors,
		color_identity: card.color_identity,
		rarity: card.rarity,
		full_art: card.full_art,
		border_color: card.border_color,
		frame_effects: card.frame_effects,
		card_faces: card.card_faces?.map(
			(face): DeckCardFaceSnapshot =>
				dropUndefined({
					name: face.name,
					mana_cost: face.mana_cost,
					type_line: face.type_line,
					artist: face.artist,
					image_uris: face.image_uris,
					oracle_text: face.oracle_text,
					flavor_text: face.flavor_text,
					power: face.power,
					toughness: face.toughness,
					loyalty: face.loyalty,
					defense: face.defense,
					colors: face.colors,
				}),
		),
	};
	return dropUndefined(snapshot);
}

function dropUndefined<T extends object>(value: T): T {
	return Object.fromEntries(Object.entries(value).filter(([, field]) => field !== undefined)) as T;
}

function toDeckCard(entry: ParsedDeckEntry, card: ScryfallCard): DeckCard {
	const oracleId = card.oracle_id ?? card.card_faces?.[0]?.oracle_id;
	return {
		scryfallId: card.id,
		...(oracleId && { oracleId }),
		name: card.name,
		quantity: entry.quantity,
		section: entry.section,
		card: toDeckCardSnapshot(card),
	};
}

// https://scryfall.com/docs/api/cards/collection
// Looks every entry up in batches of 75, one spaced request at a time.
export async function resolveCards(
	entries: ParsedDeckEntry[],
	{ api, space, signal = new AbortController().signal, onProgress }: ResolveCardsOptions,
): Promise<ResolvedCards> {
	const identifiers = new Map<string, ScryfallCardIdentifier>();
	for (const entry of entries) {
		const identifier = identifierFor(entry);
		const key = keyOf(identifier);
		if (!identifiers.has(key)) identifiers.set(key, identifier);
	}
	if (identifiers.size === 0) return { resolved: [], notFound: [] };

	const batches = chunk([...identifiers.values()], COLLECTION_BATCH_SIZE);
	const cards: ScryfallCard[] = [];
	onProgress?.({ completed: 0, total: batches.length });
	for (const [index, batch] of batches.entries()) {
		await space(signal);
		const response = await api.post<ScryfallCollection>('/cards/collection', { identifiers: batch }, { signal });
		cards.push(...response.data);
		onProgress?.({ completed: index + 1, total: batches.length });
	}

	const index = indexCards(cards);
	const resolved: DeckCard[] = [];
	const notFound = new Map<string, string>();
	for (const entry of entries) {
		const card = index.get(keyOf(identifierFor(entry)));
		if (card) resolved.push(toDeckCard(entry, card));
		else if (!notFound.has(entry.name.toLowerCase())) notFound.set(entry.name.toLowerCase(), entry.name);
	}
	return { resolved, notFound: [...notFound.values()] };
}
