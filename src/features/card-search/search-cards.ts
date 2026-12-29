import { HttpError, type HttpClient } from '@/core/api/http.client';
import type { ScryfallCard, ScryfallList } from '@/core/api/scryfall.types';
import { DEFAULT_UNIQUE, getSortParams, isPlainTextQuery, normalizeQuery, type SortDirection, type SortOrder, type UniqueMode } from './search-query';

// Scryfall serves up to 175 cards per search page.
export const SCRYFALL_PAGE_SIZE = 175;

export interface CardSearchParams {
	// Final Scryfall query, filters included.
	query: string;
	page: number;
	sort?: SortOrder;
	// `auto` (the default) is left out of the request.
	direction?: SortDirection;
	unique?: UniqueMode;
}

export interface CardSearchResult {
	cards: ScryfallCard[];
	totalCards: number;
	hasMore: boolean;
}

export const EMPTY_SEARCH_RESULT: CardSearchResult = { cards: [], totalCards: 0, hasMore: false };

// https://scryfall.com/docs/api/cards/search
// Scryfall answers 404 when a valid search has no matches: that is an empty result, not a failure.
export async function searchCards(
	api: HttpClient,
	{ query, page, sort, direction, unique }: CardSearchParams,
	signal?: AbortSignal,
): Promise<CardSearchResult> {
	const q = normalizeQuery(query);
	if (!q) return EMPTY_SEARCH_RESULT;

	try {
		const list = await api.get<ScryfallList<ScryfallCard>>('/cards/search', {
			query: {
				q,
				page,
				...(sort && getSortParams(sort, direction)),
				...(unique && unique !== DEFAULT_UNIQUE && { unique }),
			},
			signal,
		});
		return {
			cards: list.data,
			totalCards: list.total_cards ?? list.data.length,
			hasMore: list.has_more,
		};
	} catch (error) {
		if (error instanceof HttpError && error.status === 404) return EMPTY_SEARCH_RESULT;
		throw error;
	}
}

const sameName = new Intl.Collator('en', { sensitivity: 'base' });

// https://scryfall.com/docs/api/cards/named
// `/cards/search` does not tolerate typos, `/cards/named?fuzzy` does. It answers 404 for no match
// and 400 for an ambiguous one: both mean "no suggestion", never an error.
export async function findFuzzySuggestion(
	api: HttpClient,
	text: string,
	signal?: AbortSignal,
): Promise<string | null> {
	if (!isPlainTextQuery(text)) return null;
	const fuzzy = normalizeQuery(text);

	try {
		const card = await api.get<ScryfallCard>('/cards/named', { query: { fuzzy }, signal });
		return sameName.compare(card.name, fuzzy) === 0 ? null : card.name;
	} catch (error) {
		if (error instanceof HttpError && (error.status === 404 || error.status === 400)) return null;
		throw error;
	}
}

// Multi-faced cards keep their images on each face instead of the card itself.
export function getCardImageUrl(card: ScryfallCard): string | undefined {
	return card.image_uris?.normal ?? card.card_faces?.[0]?.image_uris?.normal;
}
