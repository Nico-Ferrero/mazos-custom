import { HttpError, type HttpClient } from '@/core/api/http.client';
import type { ScryfallCard, ScryfallList } from '@/core/api/scryfall.types';

// Scryfall ids are UUIDs. Anything else is rejected before a request is made.
const SCRYFALL_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function parseCardId(search: string): string | null {
	const id = new URLSearchParams(search).get('id')?.trim().toLowerCase();
	return id && SCRYFALL_ID_PATTERN.test(id) ? id : null;
}

function isNotFound(error: unknown): boolean {
	return error instanceof HttpError && error.status === 404;
}

// https://scryfall.com/docs/api/cards/id
// Resolves to null when Scryfall does not know the card, so the page can show a "not found" state.
export async function fetchCard(api: HttpClient, id: string, signal?: AbortSignal): Promise<ScryfallCard | null> {
	const cardId = id.trim();
	if (!cardId) return null;

	try {
		return await api.get<ScryfallCard>(`/cards/${encodeURIComponent(cardId)}`, { signal });
	} catch (error) {
		if (isNotFound(error)) return null;
		throw error;
	}
}

// Every printing of the same card, sorted by release date. The first page (175 prints) covers almost every card.
export async function fetchPrints(api: HttpClient, card: ScryfallCard, signal?: AbortSignal): Promise<ScryfallCard[]> {
	if (!card.oracle_id) return [];

	try {
		const list = await api.get<ScryfallList<ScryfallCard>>('/cards/search', {
			query: { q: `oracleid:${card.oracle_id}`, unique: 'prints', order: 'released' },
			signal,
		});
		return list.data;
	} catch (error) {
		if (isNotFound(error)) return [];
		throw error;
	}
}

export interface CardFaceView {
	name: string;
	manaCost?: string;
	typeLine?: string;
	oracleText?: string;
	power?: string;
	toughness?: string;
	loyalty?: string;
	flavorText?: string;
	artist?: string;
	imageUrl?: string;
}

// Normalizes single-faced and multi-faced cards into the faces to display.
// Double-faced cards keep an image per face; split and adventure cards share the card image.
export function getCardFaces(card: ScryfallCard): CardFaceView[] {
	const cardImage = card.image_uris?.large;

	if (!card.card_faces?.length) {
		return [
			{
				name: card.name,
				manaCost: card.mana_cost,
				typeLine: card.type_line,
				oracleText: card.oracle_text,
				power: card.power,
				toughness: card.toughness,
				loyalty: card.loyalty,
				flavorText: card.flavor_text,
				artist: card.artist,
				imageUrl: cardImage,
			},
		];
	}

	return card.card_faces.map((face) => ({
		name: face.name,
		manaCost: face.mana_cost,
		typeLine: face.type_line,
		oracleText: face.oracle_text,
		power: face.power,
		toughness: face.toughness,
		loyalty: face.loyalty,
		flavorText: face.flavor_text,
		artist: face.artist ?? card.artist,
		imageUrl: face.image_uris?.large ?? cardImage,
	}));
}

export function getPrintThumbnailUrl(card: ScryfallCard): string | undefined {
	return card.image_uris?.small ?? card.card_faces?.[0]?.image_uris?.small;
}

// Scryfall's `small` and `normal` images are 146 and 488 px wide.
export function getPrintThumbnailSrcSet(card: ScryfallCard): string | undefined {
	const uris = card.image_uris ?? card.card_faces?.[0]?.image_uris;
	if (!uris?.small || !uris.normal) return undefined;
	return `${uris.small} 146w, ${uris.normal} 488w`;
}

// Slide the printings carousel starts at: one before the current printing, so it is visible
// with the previous one beside it. Unknown or first printing starts at the beginning.
export function getPrintStartIndex(prints: readonly ScryfallCard[], currentId: string): number {
	const index = prints.findIndex((print) => print.id === currentId);
	return Math.max(0, index - 1);
}
