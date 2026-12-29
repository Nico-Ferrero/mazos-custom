import { describe, expect, it } from 'vitest';
import {
	EMPTY_FILTERS,
	buildScryfallQuery,
	getSortParams,
	hasActiveFilters,
	isPlainTextQuery,
	normalizeSetCode,
	normalizeQuery,
	toggleColor,
	type SearchFilters,
} from './search-query';

function filters(overrides: Partial<SearchFilters> = {}): SearchFilters {
	return { ...EMPTY_FILTERS, ...overrides };
}

describe('normalizeQuery', () => {
	it('trims and collapses whitespace runs to a single space', () => {
		expect(normalizeQuery('  lightning \t  bolt \n')).toBe('lightning bolt');
	});

	it('keeps case, accents and operators untouched', () => {
		expect(normalizeQuery(' Lim-Dûl   o:"draw a card" ')).toBe('Lim-Dûl o:"draw a card"');
	});

	it('returns an empty string for blank input', () => {
		expect(normalizeQuery('   ')).toBe('');
	});
});

describe('buildScryfallQuery', () => {
	it('returns the normalized text when no filter is active', () => {
		expect(buildScryfallQuery('  sol   ring ', EMPTY_FILTERS)).toBe('sol ring');
	});

	it('appends colors, type and rarity after the text', () => {
		expect(buildScryfallQuery('goblin', filters({ colors: ['R'], type: 'creature', rarity: 'rare' }))).toBe(
			'goblin c:r t:creature r:rare',
		);
	});

	it('writes selected colors in WUBRG order', () => {
		expect(buildScryfallQuery('', filters({ colors: ['G', 'R', 'W'] }))).toBe('c:wrg');
	});

	it('uses c:c for colorless', () => {
		expect(buildScryfallQuery('', filters({ colors: ['C'] }))).toBe('c:c');
	});

	it('ignores colorless when real colors are also selected', () => {
		expect(buildScryfallQuery('', filters({ colors: ['C', 'U'] }))).toBe('c:u');
	});

	it('searches with filters alone', () => {
		expect(buildScryfallQuery('   ', filters({ type: 'land' }))).toBe('t:land');
	});

	it('returns an empty string without text or filters', () => {
		expect(buildScryfallQuery('', EMPTY_FILTERS)).toBe('');
	});
});

describe('hasActiveFilters', () => {
	it('is false for the empty filters', () => {
		expect(hasActiveFilters(EMPTY_FILTERS)).toBe(false);
	});

	it('is true when any filter is set', () => {
		expect(hasActiveFilters(filters({ colors: ['B'] }))).toBe(true);
		expect(hasActiveFilters(filters({ type: 'instant' }))).toBe(true);
		expect(hasActiveFilters(filters({ rarity: 'mythic' }))).toBe(true);
	});
});

describe('toggleColor', () => {
	it('keeps colorless exclusive from the real colors', () => {
		expect(toggleColor(['R', 'G'], ['R', 'G', 'C'])).toEqual(['C']);
		expect(toggleColor(['C'], ['C', 'U'])).toEqual(['U']);
	});

	it('keeps a plain color selection in WUBRG order', () => {
		expect(toggleColor(['G'], ['G', 'W'])).toEqual(['W', 'G']);
	});
});

describe('isPlainTextQuery', () => {
	it('accepts plain names, apostrophes included', () => {
		expect(isPlainTextQuery('ligtning bolt')).toBe(true);
		expect(isPlainTextQuery("urza's tower")).toBe(true);
	});

	it('rejects Scryfall operators and quotes', () => {
		for (const query of ['t:goblin', 'mv<=2', 'pow>3', 'c=r', '"lightning bolt"']) {
			expect(isPlainTextQuery(query)).toBe(false);
		}
	});

	it('rejects blank text', () => {
		expect(isPlainTextQuery('  ')).toBe(false);
	});
});

describe('getSortParams', () => {
	it('maps each sort to Scryfall request params', () => {
		expect(getSortParams('edhrec')).toEqual({ order: 'edhrec' });
		expect(getSortParams('name')).toEqual({ order: 'name' });
		expect(getSortParams('released')).toEqual({ order: 'released', dir: 'desc' });
		expect(getSortParams('cmc')).toEqual({ order: 'cmc' });
	});

	it('lets an explicit direction override the natural one', () => {
		expect(getSortParams('name', 'desc')).toEqual({ order: 'name', dir: 'desc' });
		expect(getSortParams('released', 'asc')).toEqual({ order: 'released', dir: 'asc' });
		expect(getSortParams('cmc', 'asc')).toEqual({ order: 'cmc', dir: 'asc' });
	});

	it('keeps the natural direction for auto', () => {
		expect(getSortParams('name', 'auto')).toEqual({ order: 'name' });
		expect(getSortParams('released', 'auto')).toEqual({ order: 'released', dir: 'desc' });
	});
});

describe('set filter', () => {
	it('adds the set code to the query', () => {
		expect(buildScryfallQuery('goblin', filters({ set: 'dsk' }))).toBe('goblin set:dsk');
		expect(buildScryfallQuery('', filters({ set: 'dsk', rarity: 'rare' }))).toBe('r:rare set:dsk');
	});

	it('counts as an active filter', () => {
		expect(hasActiveFilters(filters({ set: 'dsk' }))).toBe(true);
	});

	it('is not part of the empty filters', () => {
		expect(EMPTY_FILTERS.set).toBeNull();
	});
});

describe('normalizeSetCode', () => {
	it('lowercases valid codes', () => {
		expect(normalizeSetCode('DSK')).toBe('dsk');
		expect(normalizeSetCode(' m21 ')).toBe('m21');
		expect(normalizeSetCode('pmei')).toBe('pmei');
		expect(normalizeSetCode('tmh2')).toBe('tmh2');
	});

	it('rejects anything that is not a 2 to 6 character alphanumeric code', () => {
		for (const value of ['', 'a', 'toolong7', 'd$k', 'set:dsk', 'ds k', null, undefined]) {
			expect(normalizeSetCode(value)).toBeNull();
		}
	});
});
