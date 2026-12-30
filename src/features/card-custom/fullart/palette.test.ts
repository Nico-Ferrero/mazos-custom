import { describe, expect, it } from 'vitest';
import {
	ACCENTS,
	PANEL_TINT,
	TEXT_COLOR,
	MUTED_TEXT_COLOR,
	basicLandSymbol,
	cardColors,
	contrastRatio,
	getCardAccent,
	getStatsBadge,
	worstCasePanelColor,
} from './palette';

describe('cardColors', () => {
	it('uses the card colors, else the mana cost, else the color identity', () => {
		expect(cardColors({ colors: ['B'], mana_cost: '{U}' })).toEqual(['B']);
		expect(cardColors({ mana_cost: '{2}{W/U}{G/P}' })).toEqual(['W', 'U', 'G']);
		expect(cardColors({ colors: [], color_identity: ['G'] })).toEqual(['G']);
		expect(cardColors({ colors: [] })).toEqual([]);
	});

	it('puts colors in the usual WUBRG order without duplicates', () => {
		expect(cardColors({ mana_cost: '{G}{W}{G}' })).toEqual(['W', 'G']);
	});
});

describe('getCardAccent', () => {
	it('gives one color a single accent, two colors a pair, more gold, none pewter', () => {
		expect(getCardAccent({ colors: ['R'] })).toEqual({ name: 'red', stops: [ACCENTS.R] });
		expect(getCardAccent({ colors: ['U', 'W'] })).toEqual({ name: 'white-blue', stops: [ACCENTS.W, ACCENTS.U] });
		expect(getCardAccent({ colors: ['W', 'U', 'B'] })).toEqual({ name: 'gold', stops: [ACCENTS.gold] });
		expect(getCardAccent({ colors: [] })).toEqual({ name: 'colorless', stops: [ACCENTS.colorless] });
	});
});

describe('legibility', () => {
	it('keeps body text at least 4.5:1 against the panel over pure white art', () => {
		const worst = worstCasePanelColor(PANEL_TINT);
		expect(contrastRatio(TEXT_COLOR, worst)).toBeGreaterThanOrEqual(4.5);
		expect(contrastRatio(MUTED_TEXT_COLOR, worst)).toBeGreaterThanOrEqual(4.5);
	});

	it('computes WCAG contrast ratios', () => {
		expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21);
		expect(contrastRatio('#777777', '#777777')).toBeCloseTo(1);
	});
});

describe('getStatsBadge', () => {
	it('shows power/toughness, loyalty or defense', () => {
		expect(getStatsBadge({ power: '4', toughness: '5' })).toEqual({ kind: 'pt', text: '4/5' });
		expect(getStatsBadge({ power: '*', toughness: '1+*' })).toEqual({ kind: 'pt', text: '*/1+*' });
		expect(getStatsBadge({ loyalty: '4' })).toEqual({ kind: 'loyalty', text: '4' });
		expect(getStatsBadge({ defense: '5' })).toEqual({ kind: 'defense', text: '5' });
		expect(getStatsBadge({})).toBeNull();
	});
});

describe('basicLandSymbol', () => {
	it('finds the mana symbol of a basic land', () => {
		expect(basicLandSymbol({ type_line: 'Basic Land — Forest', oracle_text: '({T}: Add {G}.)' })).toBe('G');
		expect(basicLandSymbol({ type_line: 'Basic Snow Land — Island', oracle_text: '({T}: Add {U}.)' })).toBe('U');
		expect(basicLandSymbol({ type_line: 'Basic Land', oracle_text: '({T}: Add {C}.)' })).toBe('C');
	});

	it('ignores other lands, and basics whose rules are not just the mana ability', () => {
		expect(basicLandSymbol({ type_line: 'Land', oracle_text: '{T}: Add {G}.' })).toBeNull();
		expect(basicLandSymbol({ type_line: 'Basic Land — Forest', oracle_text: 'Something else.' })).toBeNull();
		expect(basicLandSymbol({ type_line: 'Basic Land — Forest' })).toBe('G');
	});
});
