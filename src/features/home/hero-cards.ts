import type { HttpClient } from '@/core/api/http.client';
import type { ScryfallCard } from '@/core/api/scryfall.types';

export interface HeroCard {
	name: string;
	artist: string;
	imageUrl: string;
}

// One iconic card per mana color: white, blue, black, red, green.
export const HERO_CARD_NAMES = [
	'Swords to Plowshares',
	'Counterspell',
	'Dark Ritual',
	'Lightning Bolt',
	'Llanowar Elves',
];

// Runs at build time. Requests are sequential and each one waits for `wait` (the build's shared
// /cards/named queue) to stay under Scryfall's rate limit; a failed card is skipped so the home page still builds.
export async function fetchHeroCards(
	api: HttpClient,
	names: string[] = HERO_CARD_NAMES,
	wait: () => Promise<void> = async () => {},
): Promise<HeroCard[]> {
	const cards: HeroCard[] = [];
	for (const name of names) {
		try {
			await wait();
			const card = await api.get<ScryfallCard>('/cards/named', { query: { exact: name } });
			if (!card.image_uris) continue;
			cards.push({ name: card.name, artist: card.artist ?? 'Unknown artist', imageUrl: card.image_uris.normal });
		} catch (error) {
			// Skip: a missing card must not break the build, but leave a trace in the build log.
			console.warn(`[hero-cards] Could not load "${name}":`, error);
		}
	}
	return cards;
}
