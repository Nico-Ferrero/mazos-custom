import {
	CARD_TYPE_FILTERS,
	COLOR_FILTERS,
	DEFAULT_SORT,
	DEFAULT_SORT_DIRECTION,
	DEFAULT_UNIQUE,
	EMPTY_FILTERS,
	RARITY_FILTERS,
	SORT_DIRECTIONS,
	SORT_ORDERS,
	UNIQUE_MODES,
	hasActiveFilters,
	isOneOf,
	normalizeColors,
	normalizeQuery,
	normalizeSetCode,
	type SearchFilters,
	type SortDirection,
	type SortOrder,
	type UniqueMode,
} from './search-query';
import { withBase } from '@/shared/lib/paths';

// Base-prefixed, so it works as an href, a form action and a history URL as is.
export const SEARCH_PATH = withBase('/search');

// Everything that defines a search and lives in the URL.
export interface SearchUrlState {
	query: string;
	page: number;
	filters: SearchFilters;
	sort: SortOrder;
	direction: SortDirection;
	unique: UniqueMode;
}

export const DEFAULT_SEARCH_STATE: SearchUrlState = {
	query: '',
	page: 1,
	filters: EMPTY_FILTERS,
	sort: DEFAULT_SORT,
	direction: DEFAULT_SORT_DIRECTION,
	unique: DEFAULT_UNIQUE,
};

function oneOrNull<T extends string>(options: readonly T[], value: string | null): T | null {
	return isOneOf(options, value) ? value : null;
}

// Unknown values are ignored so a hand-edited or stale URL still loads a valid search.
export function parseSearchParams(search: string): SearchUrlState {
	const params = new URLSearchParams(search);
	const page = Number(params.get('page'));
	const colors = [...(params.get('c') ?? '').toUpperCase()].filter((letter) => isOneOf(COLOR_FILTERS, letter));
	return {
		query: normalizeQuery(params.get('q') ?? ''),
		page: Number.isInteger(page) && page > 0 ? page : 1,
		filters: {
			colors: normalizeColors(colors),
			type: oneOrNull(CARD_TYPE_FILTERS, params.get('t')),
			rarity: oneOrNull(RARITY_FILTERS, params.get('r')),
			set: normalizeSetCode(params.get('set')),
		},
		sort: oneOrNull(SORT_ORDERS, params.get('order')) ?? DEFAULT_SORT,
		direction: oneOrNull(SORT_DIRECTIONS, params.get('dir')) ?? DEFAULT_SORT_DIRECTION,
		unique: oneOrNull(UNIQUE_MODES, params.get('unique')) ?? DEFAULT_UNIQUE,
	};
}

type SearchHrefInput = Pick<SearchUrlState, 'query' | 'page'> & Partial<SearchUrlState>;

// Defaults are left out to keep shared URLs short.
export function buildSearchHref({
	query,
	page,
	filters = EMPTY_FILTERS,
	sort = DEFAULT_SORT,
	direction = DEFAULT_SORT_DIRECTION,
	unique = DEFAULT_UNIQUE,
}: SearchHrefInput): string {
	const params = new URLSearchParams();
	const q = normalizeQuery(query);
	const colors = normalizeColors(filters.colors).join('').toLowerCase();
	if (q) params.set('q', q);
	if (colors) params.set('c', colors);
	if (filters.type) params.set('t', filters.type);
	if (filters.rarity) params.set('r', filters.rarity);
	const set = normalizeSetCode(filters.set);
	if (set) params.set('set', set);
	if (sort !== DEFAULT_SORT) params.set('order', sort);
	if (direction !== DEFAULT_SORT_DIRECTION) params.set('dir', direction);
	if (unique !== DEFAULT_UNIQUE) params.set('unique', unique);
	if ((q || hasActiveFilters(filters)) && page > 1) params.set('page', String(page));
	const search = params.toString();
	return search ? `${SEARCH_PATH}?${search}` : SEARCH_PATH;
}

// Canonical identity of a search: two states with the same key send the same request.
// The shareable URL is already canonical (normalized text, WUBRG colors, defaults left out).
export function getSearchKey(state: SearchUrlState): string {
	return buildSearchHref(state);
}

// Identity of what is searched regardless of the page: every page of a search shares its API pages.
export function getResultsKey(state: SearchUrlState): string {
	return buildSearchHref({ ...state, page: 1 });
}

// State updater guard: returning the current object lets React skip the request effect.
export function keepSameSearch(current: SearchUrlState, next: SearchUrlState): SearchUrlState {
	return getSearchKey(current) === getSearchKey(next) ? current : next;
}
