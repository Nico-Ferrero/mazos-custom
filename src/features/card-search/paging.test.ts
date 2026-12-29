import { describe, expect, it } from 'vitest';
import type { ScryfallCard } from '@/core/api/scryfall.types';
import {
	UI_PAGE_SIZE,
	assemblePage,
	clampUiPage,
	getApiPageKey,
	getPageItems,
	getPageSlices,
	getShownRange,
	getTotalUiPages,
} from './paging';

function cards(prefix: string, count: number): ScryfallCard[] {
	return Array.from({ length: count }, (_, index) => ({
		id: `${prefix}-${index}`,
		name: `${prefix} ${index}`,
		frame: '2015',
		layout: 'normal',
	}));
}

describe('getPageSlices', () => {
	it('shows 36 cards per page', () => {
		expect(UI_PAGE_SIZE).toBe(36);
	});

	it('maps page 1 to the start of API page 1', () => {
		expect(getPageSlices(1)).toEqual([{ apiPage: 1, start: 0, end: 36 }]);
	});

	it('maps a page inside one API page to a single slice', () => {
		expect(getPageSlices(2)).toEqual([{ apiPage: 1, start: 36, end: 72 }]);
		// Global indices 180..215 all live in API page 2 (175..349).
		expect(getPageSlices(6)).toEqual([{ apiPage: 2, start: 5, end: 41 }]);
	});

	it('splits a page that straddles two API pages', () => {
		// Page 5 covers global indices 144..179: 31 cards from API page 1, 5 from API page 2.
		expect(getPageSlices(5)).toEqual([
			{ apiPage: 1, start: 144, end: 175 },
			{ apiPage: 2, start: 0, end: 5 },
		]);
	});

	it('treats invalid pages as page 1', () => {
		expect(getPageSlices(0)).toEqual(getPageSlices(1));
		expect(getPageSlices(-3)).toEqual(getPageSlices(1));
		expect(getPageSlices(2.5)).toEqual(getPageSlices(1));
	});
});

describe('assemblePage', () => {
	it('slices a single API page', () => {
		const page = assemblePage(getPageSlices(2), [cards('a', 175)]);
		expect(page.map((card) => card.id)).toEqual(cards('a', 175).slice(36, 72).map((card) => card.id));
	});

	it('joins the tail of one API page with the head of the next', () => {
		const page = assemblePage(getPageSlices(5), [cards('a', 175), cards('b', 175)]);
		expect(page).toHaveLength(36);
		expect(page[0].id).toBe('a-144');
		expect(page[30].id).toBe('a-174');
		expect(page[31].id).toBe('b-0');
		expect(page[35].id).toBe('b-4');
	});

	it('returns a partial last page', () => {
		// 150 results: page 5 holds indices 144..149 and needs no second API page.
		const page = assemblePage(getPageSlices(5), [cards('a', 150)]);
		expect(page.map((card) => card.id)).toEqual(['a-144', 'a-145', 'a-146', 'a-147', 'a-148', 'a-149']);
	});

	it('returns nothing for a page past the end', () => {
		expect(assemblePage(getPageSlices(3), [cards('a', 50)])).toEqual([]);
	});
});

describe('getTotalUiPages', () => {
	it('rounds up and never goes below one page', () => {
		expect(getTotalUiPages(0)).toBe(1);
		expect(getTotalUiPages(36)).toBe(1);
		expect(getTotalUiPages(37)).toBe(2);
		expect(getTotalUiPages(1234)).toBe(35);
	});
});

describe('clampUiPage', () => {
	it('keeps pages in range', () => {
		expect(clampUiPage(3, 1234)).toBe(3);
	});

	it('moves pages past the end to the last page', () => {
		expect(clampUiPage(40, 1234)).toBe(35);
		expect(clampUiPage(2, 10)).toBe(1);
	});

	it('falls back to page 1 for invalid pages or no results', () => {
		expect(clampUiPage(0, 100)).toBe(1);
		expect(clampUiPage(5, 0)).toBe(1);
	});
});

describe('getShownRange', () => {
	it('gives the 1-based range of the page', () => {
		expect(getShownRange(1, 1234)).toEqual({ from: 1, to: 36 });
		expect(getShownRange(2, 1234)).toEqual({ from: 37, to: 72 });
	});

	it('stops at the last card', () => {
		expect(getShownRange(35, 1234)).toEqual({ from: 1225, to: 1234 });
	});

	it('is empty without results', () => {
		expect(getShownRange(1, 0)).toEqual({ from: 0, to: 0 });
	});
});

describe('getApiPageKey', () => {
	const resultsKey = '/search?q=goblin';
	const keysFor = (uiPage: number) => getPageSlices(uiPage).map((slice) => getApiPageKey(resultsKey, slice.apiPage));

	it('reuses the same API page for UI pages inside it', () => {
		expect(keysFor(1)).toEqual(keysFor(2));
		expect(keysFor(1)).toEqual(keysFor(4));
	});

	it('needs both API pages for a straddling UI page', () => {
		expect(keysFor(5)).toEqual([...keysFor(1), ...keysFor(6)]);
		expect(new Set(keysFor(5)).size).toBe(2);
	});

	it('tells searches apart', () => {
		expect(getApiPageKey('/search?q=elf', 1)).not.toBe(getApiPageKey(resultsKey, 1));
	});
});

describe('getPageItems', () => {
	it('lists a single page', () => {
		expect(getPageItems(1, 1)).toEqual([1]);
	});

	it('lists every page when there are few', () => {
		expect(getPageItems(2, 3)).toEqual([1, 2, 3]);
	});

	it('shows first, last and the neighbours of the current page', () => {
		expect(getPageItems(1, 10)).toEqual([1, 2, 'ellipsis', 10]);
		expect(getPageItems(6, 10)).toEqual([1, 'ellipsis', 5, 6, 7, 'ellipsis', 10]);
		expect(getPageItems(10, 10)).toEqual([1, 'ellipsis', 9, 10]);
	});

	it('fills a one-page gap instead of hiding it behind an ellipsis', () => {
		expect(getPageItems(4, 10)).toEqual([1, 2, 3, 4, 5, 'ellipsis', 10]);
		expect(getPageItems(7, 10)).toEqual([1, 'ellipsis', 6, 7, 8, 9, 10]);
	});

	it('clamps an out-of-range current page', () => {
		expect(getPageItems(99, 5)).toEqual([1, 2, 3, 4, 5]);
		expect(getPageItems(99, 10)).toEqual([1, 'ellipsis', 9, 10]);
	});
});
