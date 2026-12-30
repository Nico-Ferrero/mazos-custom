import { DECK_SECTIONS, type DeckCard } from './deck.types';

export interface DeckImageTile {
	key: string;
	scryfallId: string;
	name: string;
	quantity: number;
	src?: string;
	srcSet?: string;
	// The deck card itself, for tiles that render a customized image.
	card: DeckCard;
}

// One image per deck card, in section display order. Double-faced cards show their front face.
// Scryfall's `small` and `normal` images are 146 and 488 px wide.
export function getDeckImageTiles(cards: DeckCard[]): DeckImageTile[] {
	return DECK_SECTIONS.flatMap((section) =>
		cards
			.filter((card) => card.section === section)
			.map((card) => ({
				key: getDeckCardKey(card),
				scryfallId: card.scryfallId,
				name: card.customName ?? card.name,
				quantity: card.quantity,
				...getDeckCardImage(card),
				card,
			})),
	);
}

// The saved snapshot's image (front face for double-faced cards), available offline right away.
export function getDeckCardImage(card: DeckCard): Pick<DeckImageTile, 'src' | 'srcSet'> {
	const uris = card.card.image_uris ?? card.card.card_faces?.[0]?.image_uris;
	return {
		src: uris?.normal ?? uris?.small,
		srcSet: uris?.small && uris.normal ? `${uris.small} 146w, ${uris.normal} 488w` : undefined,
	};
}

// The same printing can sit in several sections, so the section is part of the key.
export function getDeckCardKey(card: Pick<DeckCard, 'section' | 'scryfallId'>): string {
	return `${card.section}-${card.scryfallId}`;
}
