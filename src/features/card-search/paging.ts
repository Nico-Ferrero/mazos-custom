import type { ScryfallCard } from '@/core/api/scryfall.types';
import { SCRYFALL_PAGE_SIZE } from './search-cards';

// The catalog shows 36 cards per page (full rows at 2, 3, 4 and 6 columns), while Scryfall
// always answers 175 per request. 175 is not a multiple of 36, so some UI pages straddle two
// API pages: this module maps one onto the other.
export const UI_PAGE_SIZE = 36;

// The part of one API page that a UI page shows: indices [start, end) within that API page.
export interface ApiPageSlice {
	apiPage: number;
	start: number;
	end: number;
}

function toValidPage(page: number): number {
	return Number.isInteger(page) && page > 0 ? page : 1;
}

// One slice, or two when the page crosses an API page boundary. Slices may reach past the end
// of the results; assemblePage simply gets fewer cards then.
export function getPageSlices(
	uiPage: number,
	pageSize = UI_PAGE_SIZE,
	apiPageSize = SCRYFALL_PAGE_SIZE,
): ApiPageSlice[] {
	const first = (toValidPage(uiPage) - 1) * pageSize;
	const last = first + pageSize; // exclusive
	const slices: ApiPageSlice[] = [];
	for (let apiIndex = Math.floor(first / apiPageSize); apiIndex * apiPageSize < last; apiIndex++) {
		const apiStart = apiIndex * apiPageSize;
		slices.push({
			apiPage: apiIndex + 1,
			start: Math.max(first, apiStart) - apiStart,
			end: Math.min(last, apiStart + apiPageSize) - apiStart,
		});
	}
	return slices;
}

// `apiPages[i]` holds the cards of `slices[i].apiPage`; missing trailing pages mean the results ended.
export function assemblePage(slices: readonly ApiPageSlice[], apiPages: readonly (readonly ScryfallCard[])[]): ScryfallCard[] {
	return slices.flatMap((slice, index) => apiPages[index]?.slice(slice.start, slice.end) ?? []);
}

export function getTotalUiPages(totalCards: number, pageSize = UI_PAGE_SIZE): number {
	return Math.max(1, Math.ceil(totalCards / pageSize));
}

export function clampUiPage(page: number, totalCards: number, pageSize = UI_PAGE_SIZE): number {
	return Math.min(toValidPage(page), getTotalUiPages(totalCards, pageSize));
}

// 1-based positions of the first and last card on the page, for "Showing 37–72 of 1,234".
export function getShownRange(page: number, totalCards: number, pageSize = UI_PAGE_SIZE): { from: number; to: number } {
	if (totalCards <= 0) return { from: 0, to: 0 };
	const current = clampUiPage(page, totalCards, pageSize);
	return { from: (current - 1) * pageSize + 1, to: Math.min(current * pageSize, totalCards) };
}

// Cache key of one API page of a search; `resultsKey` identifies the search regardless of page.
export function getApiPageKey(resultsKey: string, apiPage: number): string {
	return `${resultsKey}#${apiPage}`;
}

export type PageItem = number | 'ellipsis';

// Every page when there are few; otherwise first, last and the current page with its neighbours.
// A gap of a single page shows that page instead of an ellipsis, which would hide nothing.
export function getPageItems(current: number, total: number): PageItem[] {
	const last = Math.max(1, Math.floor(total));
	if (last <= 7) return Array.from({ length: last }, (_, index) => index + 1);

	const page = Math.min(toValidPage(current), last);
	const shown = [...new Set([1, page - 1, page, page + 1, last])]
		.filter((value) => value >= 1 && value <= last)
		.sort((a, b) => a - b);

	const items: PageItem[] = [];
	for (const value of shown) {
		const previous = items.at(-1);
		if (typeof previous === 'number' && value - previous === 2) items.push(previous + 1);
		else if (typeof previous === 'number' && value - previous > 2) items.push('ellipsis');
		items.push(value);
	}
	return items;
}
