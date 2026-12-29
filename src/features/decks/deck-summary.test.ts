import { describe, expect, it } from 'vitest';
import { formatUpdatedAt, summarizeDeck } from './deck-summary';
import type { Deck, DeckCard } from './deck.types';
import { createSampleDeckInput } from './fixtures/sample-deck';

function makeDeck(cards: DeckCard[], name = 'Test'): Deck {
	return { id: 'deck-1', name, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-02T00:00:00.000Z', cards };
}

const sampleDeck = makeDeck(createSampleDeckInput().cards, 'Sample deck');

describe('summarizeDeck', () => {
	it('summarizes the sample deck', () => {
		const summary = summarizeDeck(sampleDeck);

		expect(summary).toMatchObject({
			id: 'deck-1',
			name: 'Sample deck',
			cardCount: 20,
			commanderNames: ['Kefka, Court Mage'],
			updatedAt: '2026-01-02T00:00:00.000Z',
		});
	});

	it('uses the commander front face art crop as the cover', () => {
		const commander = sampleDeck.cards.find((card) => card.section === 'commander')!;

		expect(summarizeDeck(sampleDeck).coverImage).toBe(commander.card.card_faces?.[0]?.image_uris?.art_crop);
	});

	it('falls back to the first card normal image without a commander', () => {
		const mainOnly = sampleDeck.cards.filter((card) => card.section === 'main');

		expect(summarizeDeck(makeDeck(mainOnly)).coverImage).toBe(mainOnly[0].card.image_uris?.normal);
	});

	it('has no cover and no commanders for an empty deck', () => {
		expect(summarizeDeck(makeDeck([]))).toMatchObject({ cardCount: 0, commanderNames: [], coverImage: undefined });
	});

	it('keeps every commander name, using the front face name for double-faced cards', () => {
		const partner: DeckCard = {
			scryfallId: 'p',
			name: 'Partner',
			quantity: 1,
			section: 'commander',
			card: { name: 'Partner', layout: 'normal', frame: '2015' },
		};

		expect(summarizeDeck(makeDeck([...sampleDeck.cards, partner])).commanderNames).toEqual([
			'Kefka, Court Mage',
			'Partner',
		]);
	});
});

describe('formatUpdatedAt', () => {
	const now = new Date('2026-03-10T12:00:00.000Z');

	it('says "just now" within a minute', () => {
		expect(formatUpdatedAt('2026-03-10T11:59:30.000Z', now)).toBe('just now');
	});

	it('uses relative minutes, hours and days for the last week', () => {
		expect(formatUpdatedAt('2026-03-10T11:55:00.000Z', now)).toBe('5 minutes ago');
		expect(formatUpdatedAt('2026-03-10T09:00:00.000Z', now)).toBe('3 hours ago');
		expect(formatUpdatedAt('2026-03-09T12:00:00.000Z', now)).toBe('yesterday');
		expect(formatUpdatedAt('2026-03-06T12:00:00.000Z', now)).toBe('4 days ago');
	});

	it('uses a short date after a week', () => {
		expect(formatUpdatedAt('2026-01-15T12:00:00.000Z', now)).toBe('Jan 15, 2026');
	});

	it('returns an empty string for an invalid date', () => {
		expect(formatUpdatedAt('nope', now)).toBe('');
	});
});
