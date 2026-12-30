import { describe, expect, it } from 'vitest';
import type { DeckCard, DeckCardSnapshot } from '@/features/decks/deck.types';
import {
	getDefaultCardStyle,
	getFullArtSupport,
	getOriginalStyleSupport,
	isCustomizable,
	isOriginalStyleSupported,
	resolveCardStyle,
} from './card-styles';

const normal: DeckCardSnapshot = { name: 'Sol Ring', layout: 'normal', frame: '2015', type_line: 'Artifact' };

function deckCard(card: DeckCardSnapshot, overrides: Partial<DeckCard> = {}): DeckCard {
	return { scryfallId: 'id', name: card.name, quantity: 1, section: 'main', card, ...overrides };
}

describe('isOriginalStyleSupported', () => {
	it('supports a regular 2015 printing', () => {
		expect(isOriginalStyleSupported(normal)).toEqual({ supported: true });
		expect(getOriginalStyleSupport(normal)).toMatchObject({ supported: true, template: { id: '2015-normal' } });
	});

	it.each([
		[{ full_art: true }, /full-art/],
		[{ border_color: 'borderless' as const }, /borderless/],
		[{ frame_effects: ['legendary', 'showcase'] }, /showcase/],
		[{ frame_effects: ['extendedart'] }, /extended-art/],
		[{ frame_effects: ['inverted'] }, /inverted/],
		[{ frame_effects: ['etched'] }, /etched/],
	])('rejects printings without the standard frame (%o)', (overrides, reason) => {
		const support = isOriginalStyleSupported({ ...normal, ...overrides });

		expect(support).toEqual({ supported: false, reason: expect.stringMatching(reason) });
		expect(getOriginalStyleSupport({ ...normal, ...overrides }).supported).toBe(false);
	});

	it('ignores frame effects that keep the standard frame', () => {
		expect(isOriginalStyleSupported({ ...normal, frame_effects: ['legendary', 'enchantment'] }).supported).toBe(true);
	});

	it('keeps the frame and layout reasons of the original renderer', () => {
		expect(isOriginalStyleSupported({ ...normal, frame: '1997' })).toEqual({
			supported: false,
			reason: expect.stringMatching(/1997 frame/),
		});
		expect(isOriginalStyleSupported({ ...normal, type_line: 'Legendary Planeswalker — Teferi' }).supported).toBe(false);
	});
});

describe('getFullArtSupport', () => {
	it('supports normal cards of every type, planeswalkers and full-art printings included', () => {
		for (const type_line of ['Artifact', 'Instant', 'Basic Land — Forest', 'Legendary Planeswalker — Teferi']) {
			expect(getFullArtSupport({ ...normal, type_line, full_art: true })).toEqual({ supported: true });
		}
	});

	it.each(['transform', 'modal_dfc', 'split', 'adventure', 'saga', 'flip', 'meld'])(
		'explains that the %s layout is not supported yet',
		(layout) => {
			expect(getFullArtSupport({ ...normal, layout })).toEqual({
				supported: false,
				reason: expect.stringMatching(new RegExp(`${layout} layout`)),
			});
		},
	);

	it('does not support battles yet', () => {
		expect(getFullArtSupport({ ...normal, type_line: 'Battle — Siege' })).toEqual({
			supported: false,
			reason: expect.stringMatching(/Battle/),
		});
	});
});

describe('default and resolved style', () => {
	const fullArtForest: DeckCardSnapshot = { ...normal, name: 'Forest', type_line: 'Basic Land — Forest', full_art: true };
	const saga: DeckCardSnapshot = { ...normal, layout: 'saga' };

	it('defaults to Original when it is supported, else Full art, else nothing', () => {
		expect(getDefaultCardStyle(normal)).toBe('original');
		expect(getDefaultCardStyle(fullArtForest)).toBe('fullart');
		expect(getDefaultCardStyle(saga)).toBeNull();
	});

	it('is customizable when either style is supported', () => {
		expect(isCustomizable(normal)).toBe(true);
		expect(isCustomizable(fullArtForest)).toBe(true);
		expect(isCustomizable(saga)).toBe(false);
	});

	it('uses the chosen style when it is supported and falls back otherwise', () => {
		expect(resolveCardStyle(deckCard(normal))).toBe('original');
		expect(resolveCardStyle(deckCard(normal, { style: 'fullart' }))).toBe('fullart');
		expect(resolveCardStyle(deckCard(fullArtForest, { style: 'original' }))).toBe('fullart');
		expect(resolveCardStyle(deckCard(saga, { style: 'fullart' }))).toBeNull();
	});
});
