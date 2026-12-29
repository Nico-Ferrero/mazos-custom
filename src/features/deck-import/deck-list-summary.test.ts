import { describe, expect, it } from 'vitest';
import { parseDeckList } from './parse-deck-list';
import { summarizeDeckList } from './deck-list-summary';

describe('summarizeDeckList', () => {
	it('counts cards, unique names, commanders, errors and skipped cards', () => {
		const parsed = parseDeckList('Commander\n1 Kefka, Court Mage\nDeck\n1 Anger\n2 Island\n0 Bad\nSideboard\n1 Island\nMaybeboard\n1 Mana Crypt');

		expect(summarizeDeckList(parsed)).toEqual({
			totalCards: 5,
			uniqueCards: 3,
			commanders: ['Kefka, Court Mage'],
			errorCount: 1,
			skippedCount: 1,
		});
	});

	it('is all zeros for an empty list', () => {
		expect(summarizeDeckList(parseDeckList(''))).toEqual({
			totalCards: 0,
			uniqueCards: 0,
			commanders: [],
			errorCount: 0,
			skippedCount: 0,
		});
	});
});
