import type { HttpClient } from '@/core/api/http.client';
import type { RequestSpacer } from '@/core/api/request-spacer';
import type { ScryfallCard } from '@/core/api/scryfall.types';
import { createLruCache } from '@/shared/lib/lru-cache';
import { fetchCard } from '../card-details/card-details';

export interface CardPreviewLoader {
	// Cached result: the card, null when Scryfall does not know it, undefined when not loaded yet.
	peek(id: string): ScryfallCard | null | undefined;
	load(id: string, signal: AbortSignal): Promise<ScryfallCard | null>;
}

interface CardPreviewLoaderDeps {
	api: HttpClient;
	space: RequestSpacer;
	capacity?: number;
}

// Full card data for the deck list hover preview. Results are kept in memory so reopening a
// preview costs no request; failures and aborted requests are not cached, so they retry next time.
export function createCardPreviewLoader({ api, space, capacity = 200 }: CardPreviewLoaderDeps): CardPreviewLoader {
	const cache = createLruCache<string, ScryfallCard | null>(capacity);

	return {
		peek(id) {
			return cache.has(id) ? (cache.get(id) as ScryfallCard | null) : undefined;
		},
		async load(id, signal) {
			if (cache.has(id)) return cache.get(id) as ScryfallCard | null;
			await space(signal);
			const card = await fetchCard(api, id, signal);
			cache.set(id, card);
			return card;
		},
	};
}
