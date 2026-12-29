import type { ScryfallCard, ScryfallCardFace } from '@/core/api/scryfall.types';

export type DeckSection = 'commander' | 'main' | 'sideboard';

export const DECK_SECTIONS: readonly DeckSection[] = ['commander', 'main', 'sideboard'];

export type DeckCardFaceSnapshot = Pick<ScryfallCardFace, 'name' | 'mana_cost' | 'type_line' | 'artist' | 'image_uris'>;

// The subset of a Scryfall card the deck UI and print sheet need, stored offline with the deck.
export interface DeckCardSnapshot
	extends Pick<
		ScryfallCard,
		'name' | 'layout' | 'frame' | 'type_line' | 'mana_cost' | 'image_uris' | 'set' | 'collector_number' | 'artist'
	> {
	card_faces?: DeckCardFaceSnapshot[];
}

export interface DeckCard {
	scryfallId: string;
	oracleId?: string;
	name: string;
	quantity: number;
	section: DeckSection;
	card: DeckCardSnapshot;
	// Reserved for per-card customization (not built yet).
	customName?: string;
	customArtId?: string;
}

export interface Deck {
	id: string;
	name: string;
	// ISO 8601 timestamps.
	createdAt: string;
	updatedAt: string;
	cards: DeckCard[];
}

export type NewDeck = Pick<Deck, 'name' | 'cards'>;
export type DeckChanges = Partial<NewDeck>;
