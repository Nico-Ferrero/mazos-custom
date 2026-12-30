import type { ScryfallCard } from '@/core/api/scryfall.types';
import { MAX_QUANTITY } from '@/features/deck-import/parse-deck-list';
import { toDeckCardSnapshot } from '@/features/deck-import/resolve-cards';
import type { DeckCard, DeckSection } from './deck.types';

export const MAX_COMMANDERS = 2;

export type AddCardResult = { ok: true; cards: DeckCard[]; quantity: number } | { ok: false; error: string };

// Legendary creatures, plus cards whose text allows it ("… can be your commander").
// Multi-faced cards are judged by their front face.
export function canBeCommander(card: ScryfallCard): boolean {
	const front = card.card_faces?.[0];
	const frontType = front?.type_line ?? card.type_line ?? '';
	const text = [card.oracle_text, front?.oracle_text].filter(Boolean).join('\n');
	if (/can be your commander/i.test(text)) return true;
	return /\bLegendary\b/.test(frontType) && /\bCreature\b/.test(frontType);
}

export function toNewDeckCard(card: ScryfallCard, section: DeckSection, quantity: number): DeckCard {
	const oracleId = card.oracle_id ?? card.card_faces?.[0]?.oracle_id;
	return {
		scryfallId: card.id,
		...(oracleId && { oracleId }),
		name: card.name,
		quantity: Math.min(quantity, MAX_QUANTITY),
		section,
		card: toDeckCardSnapshot(card),
	};
}

// Adds copies of one printing to a section: an existing entry of the same printing and section
// grows (up to MAX_QUANTITY), otherwise a new entry is appended. Never mutates `cards`.
export function addCardToCards(cards: DeckCard[], card: ScryfallCard, section: DeckSection, quantity = 1): AddCardResult {
	const index = cards.findIndex((entry) => entry.scryfallId === card.id && entry.section === section);
	if (index >= 0) {
		const total = Math.min(cards[index].quantity + quantity, MAX_QUANTITY);
		return { ok: true, cards: cards.with(index, { ...cards[index], quantity: total }), quantity: total };
	}
	if (section === 'commander' && cards.filter((entry) => entry.section === 'commander').length >= MAX_COMMANDERS) {
		return { ok: false, error: 'This deck already has two commanders.' };
	}
	const added = toNewDeckCard(card, section, quantity);
	return { ok: true, cards: [...cards, added], quantity: added.quantity };
}

// The confirmation shown after adding, e.g. "Added Sol Ring to Witherbloom (2 copies)."
export function formatAddedMessage(cardName: string, deckName: string, section: DeckSection, quantity: number): string {
	if (section === 'commander') return `Added ${cardName} as a commander of ${deckName}.`;
	const copies = `${quantity} ${quantity === 1 ? 'copy' : 'copies'}`;
	const target = section === 'sideboard' ? `the sideboard of ${deckName}` : deckName;
	return `Added ${cardName} to ${target} (${copies}).`;
}

// Number of copies typed by the user: a whole number from 1 to MAX_QUANTITY, otherwise null.
export function parseCopies(raw: string): number | null {
	const text = raw.trim();
	if (!/^\d+$/.test(text)) return null;
	const copies = Number(text);
	return copies >= 1 && copies <= MAX_QUANTITY ? copies : null;
}
