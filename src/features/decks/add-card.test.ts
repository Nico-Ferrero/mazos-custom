import { describe, expect, it } from 'vitest';
import type { ScryfallCard } from '@/core/api/scryfall.types';
import { addCardToCards, canBeCommander, formatAddedMessage, MAX_COMMANDERS, parseCopies, toNewDeckCard } from './add-card';
import type { DeckCard } from './deck.types';

const solRing: ScryfallCard = {
	id: 'sol-ring-id',
	oracle_id: 'sol-ring-oracle',
	name: 'Sol Ring',
	layout: 'normal',
	frame: '2015',
	type_line: 'Artifact',
	set: 'c21',
	collector_number: '263',
};

function legend(id: string, name = id): ScryfallCard {
	return { id, name, layout: 'normal', frame: '2015', type_line: 'Legendary Creature — Elf Druid' };
}

describe('canBeCommander', () => {
	it('accepts legendary creatures', () => {
		expect(canBeCommander(legend('a'))).toBe(true);
	});

	it('rejects non-legendary cards and legendary non-creatures', () => {
		expect(canBeCommander(solRing)).toBe(false);
		expect(canBeCommander({ ...solRing, type_line: 'Legendary Artifact' })).toBe(false);
		expect(canBeCommander({ ...solRing, type_line: 'Creature — Elf' })).toBe(false);
	});

	it('accepts cards whose text says they can be your commander', () => {
		const planeswalker: ScryfallCard = {
			...solRing,
			type_line: 'Legendary Planeswalker — Teferi',
			oracle_text: 'Teferi, Temporal Archmage can be your commander.',
		};
		expect(canBeCommander(planeswalker)).toBe(true);
	});

	it('uses the front face of multi-faced cards', () => {
		const dfc: ScryfallCard = {
			...solRing,
			type_line: undefined,
			card_faces: [
				{ name: 'Front', type_line: 'Legendary Creature — Human' },
				{ name: 'Back', type_line: 'Legendary Planeswalker — Jace' },
			],
		};
		expect(canBeCommander(dfc)).toBe(true);
	});
});

describe('toNewDeckCard', () => {
	it('builds a deck card from the Scryfall printing', () => {
		expect(toNewDeckCard(solRing, 'main', 2)).toEqual({
			scryfallId: 'sol-ring-id',
			oracleId: 'sol-ring-oracle',
			name: 'Sol Ring',
			quantity: 2,
			section: 'main',
			card: {
				name: 'Sol Ring',
				layout: 'normal',
				frame: '2015',
				type_line: 'Artifact',
				set: 'c21',
				collector_number: '263',
				oracle_text: '',
			},
		});
	});
});

describe('addCardToCards', () => {
	it('appends a new card', () => {
		const result = addCardToCards([], solRing, 'main');
		expect(result).toEqual({ ok: true, cards: [toNewDeckCard(solRing, 'main', 1)], quantity: 1 });
	});

	it('increments an existing entry of the same printing and section', () => {
		const existing = { ...toNewDeckCard(solRing, 'main', 1), customName: 'Ring of Sol' };
		const result = addCardToCards([existing], solRing, 'main', 2);
		expect(result).toEqual({ ok: true, cards: [{ ...existing, quantity: 3 }], quantity: 3 });
	});

	it('keeps a separate entry for a different section', () => {
		const main = toNewDeckCard(solRing, 'main', 1);
		const result = addCardToCards([main], solRing, 'sideboard');
		expect(result).toEqual({ ok: true, cards: [main, toNewDeckCard(solRing, 'sideboard', 1)], quantity: 1 });
	});

	it('caps the quantity at 250', () => {
		const existing = toNewDeckCard(solRing, 'main', 249);
		const result = addCardToCards([existing], solRing, 'main', 5);
		expect(result).toMatchObject({ ok: true, quantity: 250 });
		const huge = addCardToCards([], solRing, 'main', 1000);
		expect(huge).toMatchObject({ ok: true, quantity: 250 });
	});

	it('refuses a third commander', () => {
		const commanders: DeckCard[] = [toNewDeckCard(legend('a'), 'commander', 1), toNewDeckCard(legend('b'), 'commander', 1)];
		expect(MAX_COMMANDERS).toBe(2);
		expect(addCardToCards(commanders, legend('c'), 'commander')).toEqual({
			ok: false,
			error: 'This deck already has two commanders.',
		});
	});

	it('allows a second commander', () => {
		const first = toNewDeckCard(legend('a'), 'commander', 1);
		const result = addCardToCards([first], legend('b'), 'commander');
		expect(result).toMatchObject({ ok: true, quantity: 1 });
	});

	it('does not change the input array', () => {
		const cards = [toNewDeckCard(solRing, 'main', 1)];
		addCardToCards(cards, solRing, 'main');
		expect(cards[0].quantity).toBe(1);
	});
});

describe('formatAddedMessage', () => {
	it('names the card, the deck and the resulting copies', () => {
		expect(formatAddedMessage('Sol Ring', 'Witherbloom', 'main', 2)).toBe('Added Sol Ring to Witherbloom (2 copies).');
		expect(formatAddedMessage('Sol Ring', 'Witherbloom', 'main', 1)).toBe('Added Sol Ring to Witherbloom (1 copy).');
	});

	it('mentions the sideboard and the commander zone', () => {
		expect(formatAddedMessage('Counterspell', 'Witherbloom', 'sideboard', 1)).toBe(
			'Added Counterspell to the sideboard of Witherbloom (1 copy).',
		);
		expect(formatAddedMessage('Ellivere', 'Witherbloom', 'commander', 1)).toBe('Added Ellivere as a commander of Witherbloom.');
	});
});

describe('parseCopies', () => {
	it('accepts whole numbers from 1 to 250', () => {
		expect(parseCopies('1')).toBe(1);
		expect(parseCopies(' 4 ')).toBe(4);
		expect(parseCopies('250')).toBe(250);
	});

	it('rejects empty, zero, negative, decimal and non-numeric input', () => {
		for (const raw of ['', '0', '-2', '1.5', 'abc', '3x']) expect(parseCopies(raw)).toBeNull();
	});

	it('rejects more than 250 copies', () => {
		expect(parseCopies('251')).toBeNull();
	});
});
