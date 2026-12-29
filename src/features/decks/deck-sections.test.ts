import { describe, expect, it } from 'vitest';
import type { DeckCard, DeckSection } from './deck.types';
import { countCards, groupBySection } from './deck-sections';

function deckCard(name: string, section: DeckSection, quantity = 1): DeckCard {
	return { scryfallId: name, name, quantity, section, card: { name, layout: 'normal', frame: '2015' } };
}

describe('groupBySection', () => {
	it('groups cards in commander, main, sideboard order and leaves out empty sections', () => {
		const cards = [deckCard('Island', 'main', 2), deckCard('Kefka', 'commander'), deckCard('Anger', 'main')];

		expect(groupBySection(cards)).toEqual([
			{ section: 'commander', label: 'Commander', count: 1, cards: [cards[1]] },
			{ section: 'main', label: 'Main', count: 3, cards: [cards[0], cards[2]] },
		]);
	});
});

describe('countCards', () => {
	it('sums quantities', () => {
		expect(countCards([deckCard('Island', 'main', 2), deckCard('Kefka', 'commander')])).toBe(3);
	});
});
