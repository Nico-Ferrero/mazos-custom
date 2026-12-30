// Subset of the Scryfall Card object. Extend as features need more fields.
// https://scryfall.com/docs/api/cards
export interface ScryfallImageUris {
	small: string;
	normal: string;
	large: string;
	png: string;
	art_crop: string;
	border_crop: string;
}

// Faces of multi-faced cards (transform, modal_dfc, split, flip...).
export interface ScryfallCardFace {
	name: string;
	// Only set on reversible cards, whose faces carry their own oracle id.
	oracle_id?: string;
	mana_cost?: string;
	type_line?: string;
	oracle_text?: string;
	power?: string;
	toughness?: string;
	loyalty?: string;
	defense?: string;
	flavor_text?: string;
	artist?: string;
	colors?: ScryfallColor[];
	image_uris?: ScryfallImageUris;
}

export type ScryfallColor = 'W' | 'U' | 'B' | 'R' | 'G';

export type ScryfallBorderColor = 'black' | 'white' | 'borderless' | 'silver' | 'gold' | 'yellow';

export type ScryfallRarity = 'common' | 'uncommon' | 'rare' | 'special' | 'mythic' | 'bonus';

export interface ScryfallCard {
	id: string;
	// Missing on reversible cards, where it lives on each face instead.
	oracle_id?: string;
	name: string;
	artist?: string;
	frame: string;
	layout: string;
	image_uris?: ScryfallImageUris;
	card_faces?: ScryfallCardFace[];
	type_line?: string;
	mana_cost?: string;
	set_name?: string;
	set?: string;
	collector_number?: string;
	rarity?: ScryfallRarity;
	released_at?: string;
	oracle_text?: string;
	power?: string;
	toughness?: string;
	loyalty?: string;
	defense?: string;
	flavor_text?: string;
	colors?: ScryfallColor[];
	color_identity?: ScryfallColor[];
	full_art?: boolean;
	border_color?: ScryfallBorderColor;
	// e.g. 'showcase', 'extendedart', 'inverted', 'etched', 'legendary'.
	frame_effects?: string[];
	scryfall_uri?: string;
}

// Paginated list wrapper. https://scryfall.com/docs/api/lists
export interface ScryfallList<T> {
	object: 'list';
	data: T[];
	has_more: boolean;
	next_page?: string;
	total_cards?: number;
}

export interface ScryfallError {
	object: 'error';
	status: number;
	code: string;
	details: string;
}

// List of strings, e.g. card names from autocomplete. https://scryfall.com/docs/api/catalogs
export interface ScryfallCatalog {
	object: 'catalog';
	total_values: number;
	data: string[];
}

// One way to point at a card in POST /cards/collection. https://scryfall.com/docs/api/cards/collection
export type ScryfallCardIdentifier =
	| { id: string }
	| { name: string }
	| { name: string; set: string }
	| { set: string; collector_number: string };

export interface ScryfallCollection {
	object: 'list';
	data: ScryfallCard[];
	// Identifiers that matched no card, echoed as sent.
	not_found: ScryfallCardIdentifier[];
}

// Subset of the Scryfall Set object. https://scryfall.com/docs/api/sets
export interface ScryfallSet {
	code: string;
	name: string;
	set_type: string;
	// ISO date (YYYY-MM-DD); missing for a few sets without a known date.
	released_at?: string;
	// Black monochrome SVG.
	icon_svg_uri: string;
	card_count: number;
	digital: boolean;
	// Set this one belongs to, e.g. a token or promo set of an expansion.
	parent_set_code?: string;
}
