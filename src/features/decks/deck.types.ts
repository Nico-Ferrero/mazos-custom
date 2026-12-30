import type { ScryfallCard, ScryfallCardFace } from '@/core/api/scryfall.types';

export type DeckSection = 'commander' | 'main' | 'sideboard';

export const DECK_SECTIONS: readonly DeckSection[] = ['commander', 'main', 'sideboard'];

export type DeckCardFaceSnapshot = Pick<
	ScryfallCardFace,
	| 'name'
	| 'mana_cost'
	| 'type_line'
	| 'artist'
	| 'image_uris'
	| 'oracle_text'
	| 'flavor_text'
	| 'power'
	| 'toughness'
	| 'loyalty'
	| 'defense'
	| 'colors'
>;

// The subset of a Scryfall card the deck UI, print sheet and card styles need, stored offline
// with the deck. Decks saved before the rules fields existed are backfilled on load.
export interface DeckCardSnapshot
	extends Pick<
		ScryfallCard,
		| 'name'
		| 'layout'
		| 'frame'
		| 'type_line'
		| 'mana_cost'
		| 'image_uris'
		| 'set'
		| 'collector_number'
		| 'artist'
		| 'oracle_text'
		| 'flavor_text'
		| 'power'
		| 'toughness'
		| 'loyalty'
		| 'defense'
		| 'colors'
		| 'color_identity'
		| 'rarity'
		| 'full_art'
		| 'border_color'
		| 'frame_effects'
	> {
	card_faces?: DeckCardFaceSnapshot[];
}

// 'original' patches the printed image; 'fullart' redraws the whole card on this app's own frame.
export type CardStyle = 'original' | 'fullart';

export interface DeckCard {
	scryfallId: string;
	oracleId?: string;
	name: string;
	quantity: number;
	section: DeckSection;
	card: DeckCardSnapshot;
	// Home-play proxy customization: only the name, the subtypes and the art change, the rest
	// stays original.
	customName?: string;
	// Replaces the subtypes after the type line's em dash; undefined keeps the printed ones and
	// an empty string removes them. The base type ("Legendary Creature") never changes.
	customSubtypes?: string;
	custom?: DeckCardArtCustomization;
	// Undefined uses the card's default style (see resolveCardStyle).
	style?: CardStyle;
	// Full art without an uploaded artwork: how the card's own art is framed.
	cardArtCrop?: ArtCrop;
}

// Pan offsets in [-1, 1] (0 = centered) and zoom >= 1 over a cover-fit of the art window.
export interface ArtCrop {
	x: number;
	y: number;
	zoom: number;
}

export interface DeckCardArtCustomization {
	artworkId: string;
	crop: ArtCrop;
}

// `null` removes the field; an omitted field stays as it is.
export interface DeckCardCustomizationPatch {
	customName?: string | null;
	customSubtypes?: string | null;
	custom?: DeckCardArtCustomization | null;
	style?: CardStyle | null;
	cardArtCrop?: ArtCrop | null;
}

// The user's original image, stored once and referenced by id from deck cards.
export interface Artwork {
	id: string;
	blob: Blob;
	width: number;
	height: number;
	// ISO 8601 timestamp.
	createdAt: string;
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
