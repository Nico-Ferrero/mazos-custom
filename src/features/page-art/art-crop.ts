import type { HttpClient } from '@/core/api/http.client';
import type { ScryfallCard } from '@/core/api/scryfall.types';

export interface PageArt {
	name: string;
	artist: string;
	artUrl: string;
	scryfallUri: string;
}

function scryfallSearchUrl(cardName: string): string {
	return `https://scryfall.com/search?q=${encodeURIComponent(`!"${cardName}"`)}`;
}

// Runs at build time. A failure resolves to null so the page still builds, with a trace in the build log.
export async function fetchArtCrop(api: HttpClient, cardName: string): Promise<PageArt | null> {
	try {
		const card = await api.get<ScryfallCard>('/cards/named', { query: { exact: cardName } });
		// Double-faced cards keep their art on each face: the front face represents the card.
		const face = card.image_uris ? undefined : card.card_faces?.[0];
		const artUrl = (face?.image_uris ?? card.image_uris)?.art_crop;
		if (!artUrl) {
			console.warn(`[page-art] "${cardName}" has no art crop.`);
			return null;
		}

		return {
			name: face?.name ?? card.name,
			artist: face?.artist ?? card.artist ?? 'Unknown artist',
			artUrl,
			scryfallUri: card.scryfall_uri ?? scryfallSearchUrl(cardName),
		};
	} catch (error) {
		console.warn(`[page-art] Could not load "${cardName}":`, error);
		return null;
	}
}

// Build time: loads a banner's pool one card after another (`wait` spaces the requests).
// Cards that fail are skipped, so a pool can come back shorter, or empty.
export async function fetchArtPool(
	api: HttpClient,
	cardNames: readonly string[],
	wait: () => Promise<void> = async () => {},
): Promise<PageArt[]> {
	const pool: PageArt[] = [];
	for (const cardName of cardNames) {
		await wait();
		const art = await fetchArtCrop(api, cardName);
		if (art) pool.push(art);
	}
	return pool;
}
