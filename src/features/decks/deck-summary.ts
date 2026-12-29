import { getDeckImageTiles } from './deck-images';
import type { Deck, DeckCard } from './deck.types';

export interface DeckSummary {
	id: string;
	name: string;
	cardCount: number;
	commanderNames: string[];
	coverImage?: string;
	updatedAt: string;
}

// What the "My decks" list shows for one deck, derived from the saved snapshot only.
export function summarizeDeck(deck: Deck): DeckSummary {
	const commanders = deck.cards.filter((card) => card.section === 'commander');
	return {
		id: deck.id,
		name: deck.name,
		cardCount: deck.cards.reduce((total, card) => total + card.quantity, 0),
		commanderNames: commanders.map(getFrontFaceName),
		coverImage: getCommanderArt(commanders[0]) ?? getDeckImageTiles(deck.cards)[0]?.src,
		updatedAt: deck.updatedAt,
	};
}

function getFrontFaceName(card: DeckCard): string {
	return card.card.card_faces?.[0]?.name ?? card.name;
}

function getCommanderArt(card: DeckCard | undefined): string | undefined {
	return (card?.card.image_uris ?? card?.card.card_faces?.[0]?.image_uris)?.art_crop;
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const WEEK = 7 * DAY;

const relativeFormat = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
const dateFormat = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', year: 'numeric' });

// "just now", "5 minutes ago", "yesterday"… for the last week, then a short date.
export function formatUpdatedAt(iso: string, now: Date = new Date()): string {
	const date = new Date(iso);
	if (Number.isNaN(date.getTime())) return '';
	const elapsed = now.getTime() - date.getTime();
	if (elapsed < MINUTE) return 'just now';
	if (elapsed < HOUR) return relativeFormat.format(-Math.floor(elapsed / MINUTE), 'minute');
	if (elapsed < DAY) return relativeFormat.format(-Math.floor(elapsed / HOUR), 'hour');
	if (elapsed < WEEK) return relativeFormat.format(-Math.floor(elapsed / DAY), 'day');
	return dateFormat.format(date);
}
