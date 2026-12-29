import { DECK_SECTIONS, type DeckCard, type DeckSection } from './deck.types';

export const SECTION_LABELS: Record<DeckSection, string> = {
	commander: 'Commander',
	main: 'Main',
	sideboard: 'Sideboard',
};

export interface DeckSectionGroup {
	section: DeckSection;
	label: string;
	count: number;
	cards: DeckCard[];
}

export function countCards(cards: DeckCard[]): number {
	return cards.reduce((sum, card) => sum + card.quantity, 0);
}

// Sections in display order; empty ones are left out.
export function groupBySection(cards: DeckCard[]): DeckSectionGroup[] {
	return DECK_SECTIONS.map((section) => {
		const inSection = cards.filter((card) => card.section === section);
		return { section, label: SECTION_LABELS[section], count: countCards(inSection), cards: inSection };
	}).filter((group) => group.cards.length > 0);
}
