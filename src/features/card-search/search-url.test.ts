import { afterEach, describe, expect, it, vi } from 'vitest';
import { withBase } from '@/shared/lib/paths';
import { EMPTY_FILTERS } from './search-query';
import {
	DEFAULT_SEARCH_STATE,
	buildSearchHref,
	getResultsKey,
	getSearchKey,
	keepSameSearch,
	parseSearchParams,
	type SearchUrlState,
} from './search-url';

describe('parseSearchParams', () => {
	it('reads the query and page', () => {
		expect(parseSearchParams('?q=t%3Agoblin+c%3Ared&page=3')).toEqual({
			...DEFAULT_SEARCH_STATE,
			query: 't:goblin c:red',
			page: 3,
		});
	});

	it('defaults to an empty query on page 1 with no filters', () => {
		expect(parseSearchParams('')).toEqual({
			query: '',
			page: 1,
			filters: EMPTY_FILTERS,
			sort: 'edhrec',
			direction: 'auto',
			unique: 'cards',
		});
	});

	it('normalizes the query whitespace', () => {
		expect(parseSearchParams('?q=++sol+++ring+').query).toBe('sol ring');
	});

	it('falls back to page 1 for invalid pages', () => {
		expect(parseSearchParams('?q=elf&page=0').page).toBe(1);
		expect(parseSearchParams('?q=elf&page=-2').page).toBe(1);
		expect(parseSearchParams('?q=elf&page=abc').page).toBe(1);
		expect(parseSearchParams('?q=elf&page=2.5').page).toBe(1);
	});

	it('reads filters, sort, direction and unique mode', () => {
		expect(parseSearchParams('?q=goblin&c=rg&t=creature&r=rare&order=cmc&dir=desc&unique=art&page=2')).toEqual({
			query: 'goblin',
			page: 2,
			filters: { colors: ['R', 'G'], type: 'creature', rarity: 'rare', set: null },
			sort: 'cmc',
			direction: 'desc',
			unique: 'art',
		});
	});

	it('reads colors case-insensitively in WUBRG order without duplicates', () => {
		expect(parseSearchParams('?c=GwRg').filters.colors).toEqual(['W', 'R', 'G']);
	});

	it('ignores unknown values', () => {
		expect(parseSearchParams('?c=xyz&t=wizard&r=legendary&order=price&dir=up&unique=prints')).toEqual(DEFAULT_SEARCH_STATE);
		expect(parseSearchParams('?c=rx').filters.colors).toEqual(['R']);
	});

	it('keeps colorless only when it is the sole color', () => {
		expect(parseSearchParams('?c=c').filters.colors).toEqual(['C']);
		expect(parseSearchParams('?c=cu').filters.colors).toEqual(['U']);
	});
});

describe('buildSearchHref', () => {
	it('builds a shareable search URL', () => {
		expect(buildSearchHref({ query: 't:goblin c:red', page: 2 })).toBe(withBase('/search?q=t%3Agoblin+c%3Ared&page=2'));
	});

	it('omits page 1 and blank queries', () => {
		expect(buildSearchHref({ query: 'elf', page: 1 })).toBe(withBase('/search?q=elf'));
		expect(buildSearchHref({ query: '  ', page: 1 })).toBe(withBase('/search'));
	});

	it('normalizes the query whitespace', () => {
		expect(buildSearchHref({ query: '  sol   ring ', page: 1 })).toBe(withBase('/search?q=sol+ring'));
	});

	it('writes filters, sort, direction and unique mode', () => {
		expect(
			buildSearchHref({
				query: 'goblin',
				page: 2,
				filters: { colors: ['G', 'R'], type: 'creature', rarity: 'rare', set: 'dsk' },
				sort: 'cmc',
				direction: 'asc',
				unique: 'art',
			}),
		).toBe(withBase('/search?q=goblin&c=rg&t=creature&r=rare&set=dsk&order=cmc&dir=asc&unique=art&page=2'));
	});

	it('omits default filters, sort, direction and unique mode', () => {
		expect(buildSearchHref({ ...DEFAULT_SEARCH_STATE, query: 'elf' })).toBe(withBase('/search?q=elf'));
	});

	it('keeps the page when only filters are set', () => {
		expect(buildSearchHref({ query: '', page: 3, filters: { ...EMPTY_FILTERS, type: 'land' } })).toBe(
			withBase('/search?t=land&page=3'),
		);
	});

	it('round-trips through parseSearchParams', () => {
		const state = {
			query: 'dragon',
			page: 4,
			filters: { colors: ['C' as const], type: 'artifact' as const, rarity: 'mythic' as const, set: 'mh3' },
			sort: 'released' as const,
			direction: 'asc' as const,
			unique: 'art' as const,
		};
		const href = buildSearchHref(state);
		expect(parseSearchParams(href.slice(href.indexOf('?')))).toEqual(state);
	});
});

describe('getSearchKey', () => {
	const base: SearchUrlState = {
		query: 'goblin',
		page: 1,
		filters: { colors: ['R', 'G'], type: 'creature', rarity: null, set: null },
		sort: 'name',
		direction: 'auto',
		unique: 'cards',
	};

	it('is the same for identical states built separately', () => {
		expect(getSearchKey({ ...base, filters: { ...base.filters } })).toBe(getSearchKey(base));
	});

	it('ignores color order and extra whitespace', () => {
		const messy = { ...base, query: '  goblin  ', filters: { ...base.filters, colors: ['G' as const, 'R' as const] } };
		expect(getSearchKey(messy)).toBe(getSearchKey(base));
	});

	it('changes when anything that is searched changes', () => {
		const key = getSearchKey(base);
		expect(getSearchKey({ ...base, query: 'elf' })).not.toBe(key);
		expect(getSearchKey({ ...base, page: 2 })).not.toBe(key);
		expect(getSearchKey({ ...base, filters: { ...base.filters, rarity: 'rare' } })).not.toBe(key);
		expect(getSearchKey({ ...base, sort: 'cmc' })).not.toBe(key);
		expect(getSearchKey({ ...base, unique: 'art' })).not.toBe(key);
		expect(getSearchKey({ ...base, direction: 'desc' })).not.toBe(key);
		expect(getSearchKey({ ...base, filters: { ...base.filters, set: 'dsk' } })).not.toBe(key);
	});

	it('tells each direction apart', () => {
		const keys = (['auto', 'asc', 'desc'] as const).map((direction) => getSearchKey({ ...base, direction }));
		expect(new Set(keys).size).toBe(3);
	});
});

describe('set param', () => {
	it('reads a set code case-insensitively', () => {
		expect(parseSearchParams('?set=DSK').filters.set).toBe('dsk');
	});

	it('ignores invalid set codes', () => {
		expect(parseSearchParams('?set=d%24k').filters.set).toBeNull();
		expect(parseSearchParams('?set=toolong7').filters.set).toBeNull();
		expect(parseSearchParams('?set=').filters.set).toBeNull();
	});

	it('builds a set-only search', () => {
		expect(buildSearchHref({ ...DEFAULT_SEARCH_STATE, filters: { ...EMPTY_FILTERS, set: 'dsk' } })).toBe(withBase('/search?set=dsk'));
	});
});

describe('getResultsKey', () => {
	const base: SearchUrlState = { ...DEFAULT_SEARCH_STATE, query: 'goblin' };

	it('ignores the page, so every page of a search shares its API pages', () => {
		expect(getResultsKey({ ...base, page: 7 })).toBe(getResultsKey(base));
	});

	it('changes when the set changes', () => {
		const inSet = { ...base, filters: { ...base.filters, set: 'dsk' } };
		expect(getResultsKey(inSet)).not.toBe(getResultsKey(base));
		expect(getResultsKey({ ...inSet, filters: { ...inSet.filters } })).toBe(getResultsKey(inSet));
	});
});

describe('keepSameSearch', () => {
	it('keeps the current object when the next state searches the same thing', () => {
		const current: SearchUrlState = { ...DEFAULT_SEARCH_STATE, query: 'sol ring' };
		const next: SearchUrlState = { ...current, query: ' sol  ring ', filters: { ...current.filters } };

		expect(keepSameSearch(current, next)).toBe(current);
	});

	it('keeps the current object when the direction is unchanged', () => {
		const current: SearchUrlState = { ...DEFAULT_SEARCH_STATE, query: 'sol ring', direction: 'desc' };

		expect(keepSameSearch(current, { ...current, direction: 'desc' })).toBe(current);
	});

	it('takes the next state when only the direction changes', () => {
		const current: SearchUrlState = { ...DEFAULT_SEARCH_STATE, query: 'sol ring' };
		const next: SearchUrlState = { ...current, direction: 'asc' };

		expect(keepSameSearch(current, next)).toBe(next);
	});

	it('takes the next state when it searches something else', () => {
		const current: SearchUrlState = { ...DEFAULT_SEARCH_STATE, query: 'sol ring' };
		const next: SearchUrlState = { ...current, sort: 'released' };

		expect(keepSameSearch(current, next)).toBe(next);
	});

	it('keeps the current object when the same set is picked again', () => {
		const current: SearchUrlState = { ...DEFAULT_SEARCH_STATE, filters: { ...EMPTY_FILTERS, set: 'dsk' } };

		expect(keepSameSearch(current, { ...current, filters: { ...EMPTY_FILTERS, set: 'dsk' } })).toBe(current);
	});
});

describe('under a project base path', () => {
	afterEach(() => {
		vi.unstubAllEnvs();
		vi.resetModules();
	});

	it('builds search hrefs prefixed with the base', async () => {
		vi.stubEnv('BASE_URL', '/mazos-custom/');
		vi.resetModules();
		const { SEARCH_PATH, buildSearchHref } = await import('./search-url');
		expect(SEARCH_PATH).toBe('/mazos-custom/search');
		expect(buildSearchHref({ query: 'elf', page: 2 })).toBe('/mazos-custom/search?q=elf&page=2');
		expect(buildSearchHref({ query: '', page: 1 })).toBe('/mazos-custom/search');
	});
});
