import { describe, expect, it } from 'vitest';
import { getSymbolUrl, parseSymbolText } from './card-symbols';

describe('parseSymbolText', () => {
	it('splits a mana cost into symbols', () => {
		expect(parseSymbolText('{2}{R}{W/U}')).toEqual([
			{ type: 'symbol', symbol: '{2}', code: '2' },
			{ type: 'symbol', symbol: '{R}', code: 'R' },
			{ type: 'symbol', symbol: '{W/U}', code: 'WU' },
		]);
	});

	it('keeps the text around inline symbols, line breaks included', () => {
		expect(parseSymbolText('{T}: Add {G}.\nDraw a card.')).toEqual([
			{ type: 'symbol', symbol: '{T}', code: 'T' },
			{ type: 'text', value: ': Add ' },
			{ type: 'symbol', symbol: '{G}', code: 'G' },
			{ type: 'text', value: '.\nDraw a card.' },
		]);
	});

	it('returns plain text untouched and nothing for an empty string', () => {
		expect(parseSymbolText('Flying')).toEqual([{ type: 'text', value: 'Flying' }]);
		expect(parseSymbolText('')).toEqual([]);
	});

	it('leaves unmatched braces as text', () => {
		expect(parseSymbolText('Choose {one')).toEqual([{ type: 'text', value: 'Choose {one' }]);
	});
});

describe('getSymbolUrl', () => {
	it('points to the official Scryfall SVG for the symbol', () => {
		expect(getSymbolUrl('WU')).toBe('https://svgs.scryfall.io/card-symbols/WU.svg');
		expect(getSymbolUrl('T')).toBe('https://svgs.scryfall.io/card-symbols/T.svg');
	});
});
