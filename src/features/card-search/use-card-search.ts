import { useCallback, useEffect, useRef, useState } from 'react';
import { HttpError } from '@/core/api/http.client';
import { scryfallApi, spaceScryfallRequest } from '@/core/api/scryfall.client';
import type { ScryfallError } from '@/core/api/scryfall.types';
import { createLruCache } from '@/shared/lib/lru-cache';
import { saveLastSearch } from './last-search';
import { assemblePage, clampUiPage, getApiPageKey, getPageSlices, getTotalUiPages, type ApiPageSlice } from './paging';
import { findFuzzySuggestion, searchCards, type CardSearchResult } from './search-cards';
import { buildScryfallQuery, normalizeQuery, type SearchFilters, type SortDirection, type SortOrder, type UniqueMode } from './search-query';
import {
	DEFAULT_SEARCH_STATE,
	buildSearchHref,
	getResultsKey,
	keepSameSearch,
	parseSearchParams,
	type SearchUrlState,
} from './search-url';

const DEBOUNCE_MS = 300;

export type CardSearchState =
	| { status: 'idle' }
	| { status: 'loading' }
	// `suggestion` is a fuzzy name match offered when a plain-text search finds nothing.
	| { status: 'success'; result: CardSearchResult; suggestion?: string }
	| { status: 'error'; message: string };

// Anything that changes what is searched, except the typed text, which is debounced.
export type SearchOptionsPatch = Partial<{
	filters: SearchFilters;
	sort: SortOrder;
	direction: SortDirection;
	unique: UniqueMode;
}>;

function isScryfallError(body: unknown): body is ScryfallError {
	return typeof body === 'object' && body !== null && (body as { object?: unknown }).object === 'error';
}

function describeError(error: unknown): string {
	if (error instanceof HttpError && error.status === 400 && isScryfallError(error.body)) {
		return `${error.body.details} Check the search syntax and try again.`;
	}
	return 'Scryfall did not respond. Check your connection and try again.';
}

// API pages (175 cards each) already fetched during this visit, keyed by getApiPageKey, so moving
// between UI pages inside one API page sends no request. Errors are never stored.
const apiPageCache = createLruCache<string, CardSearchResult>(30);
// Fuzzy suggestions for searches with no results, keyed by getResultsKey; null means none.
const suggestionCache = createLruCache<string, string | null>(30);

// The API pages a UI page needs, once the first one is known: a straddling page only needs the
// second when the results go on past the first.
function neededApiPages(slices: ApiPageSlice[], first: CardSearchResult | undefined): number {
	return first && first.hasMore ? slices.length : 1;
}

function isPastTheEnd(error: unknown): boolean {
	// Scryfall answers 422 when the requested page is beyond the last one.
	return error instanceof HttpError && error.status === 422;
}

// Owns the search input, the committed search (URL state), the request lifecycle and URL sync.
export function useCardSearch() {
	const [input, setInput] = useState('');
	const [search, setSearch] = useState<SearchUrlState>(DEFAULT_SEARCH_STATE);
	const [state, setState] = useState<CardSearchState>({ status: 'idle' });
	const [isReady, setIsReady] = useState(false);
	const [retryCount, setRetryCount] = useState(0);
	// Retries bypass the cache for the retried search.
	const handledRetry = useRef(0);

	// Read the initial search from the URL after hydration to keep server and client markup identical.
	useEffect(() => {
		const initial = parseSearchParams(window.location.search);
		setInput(initial.query);
		setSearch(initial);
		setIsReady(true);
	}, []);

	// Commit typed text after a pause; a new query always starts on page 1.
	useEffect(() => {
		const query = normalizeQuery(input);
		if (!isReady || query === search.query) return;
		const timer = setTimeout(() => setSearch((current) => keepSameSearch(current, { ...current, query, page: 1 })), DEBOUNCE_MS);
		return () => clearTimeout(timer);
	}, [input, isReady, search.query]);

	useEffect(() => {
		if (!isReady) return;
		const href = buildSearchHref(search);
		window.history.replaceState(null, '', href);
		// Lets the card page link back to exactly this search.
		saveLastSearch(href);

		const query = buildScryfallQuery(search.query, search.filters);
		if (!query) {
			setState({ status: 'idle' });
			return;
		}

		const resultsKey = getResultsKey(search);
		const slices = getPageSlices(search.page);
		const isRetry = retryCount !== handledRetry.current;
		handledRetry.current = retryCount;
		// Retries bypass the cache for the retried search.
		const readCached = (apiPage: number) => (isRetry ? undefined : apiPageCache.get(getApiPageKey(resultsKey, apiPage)));

		// Shows the UI page, or moves to the last page when the URL asked for one past the end.
		function show(pages: CardSearchResult[], suggestion?: string): void {
			const totalCards = pages[0].totalCards;
			const page = clampUiPage(search.page, totalCards);
			if (page !== search.page) {
				setSearch((current) => (current === search ? { ...current, page } : current));
				return;
			}
			const result: CardSearchResult = {
				cards: assemblePage(slices, pages.map((apiPage) => apiPage.cards)),
				totalCards,
				hasMore: page < getTotalUiPages(totalCards),
			};
			setState({ status: 'success', result, ...(suggestion && { suggestion }) });
		}

		const cachedFirst = readCached(slices[0].apiPage);
		const cachedPages = slices.slice(0, neededApiPages(slices, cachedFirst)).map((slice) => readCached(slice.apiPage));
		if (cachedPages.every((apiPage) => apiPage !== undefined)) {
			const suggestion = cachedPages[0].totalCards === 0 ? suggestionCache.get(resultsKey) : null;
			// An empty result whose suggestion was never looked up still needs the request below.
			if (suggestion !== undefined) {
				show(cachedPages, suggestion ?? undefined);
				return;
			}
		}

		const controller = new AbortController();
		// Keep calls spaced out to respect Scryfall's rate limit.
		async function spaced<T>(request: () => Promise<T>): Promise<T> {
			await spaceScryfallRequest(controller.signal);
			return request();
		}

		async function fetchApiPage(apiPage: number): Promise<CardSearchResult> {
			const cached = readCached(apiPage);
			if (cached) return cached;
			const result = await spaced(() =>
				searchCards(
					scryfallApi,
					{ query, page: apiPage, sort: search.sort, direction: search.direction, unique: search.unique },
					controller.signal,
				),
			);
			apiPageCache.set(getApiPageKey(resultsKey, apiPage), result);
			return result;
		}

		setState({ status: 'loading' });

		(async () => {
			const pages: CardSearchResult[] = [];
			try {
				try {
					pages.push(await fetchApiPage(slices[0].apiPage));
				} catch (error) {
					if (!isPastTheEnd(error) || slices[0].apiPage === 1) throw error;
					// The URL points past the last page: learn the total from page 1, then clamp.
					const firstPage = await fetchApiPage(1);
					if (controller.signal.aborted) return;
					const page = clampUiPage(search.page, firstPage.totalCards);
					setSearch((current) => (current === search ? { ...current, page } : current));
					return;
				}
				if (neededApiPages(slices, pages[0]) > 1) pages.push(await fetchApiPage(slices[1].apiPage));
			} catch (error) {
				if (controller.signal.aborted) return;
				setState({ status: 'error', message: describeError(error) });
				return;
			}
			if (controller.signal.aborted) return;

			show(pages);
			if (pages[0].totalCards > 0) return;

			// No results: offer a fuzzy name match for plain-text searches.
			let suggestion: string | null = null;
			try {
				suggestion = await spaced(() => findFuzzySuggestion(scryfallApi, search.query, controller.signal));
			} catch {
				// A failed suggestion only means no suggestion: the empty result already stands.
			}
			if (controller.signal.aborted) return;
			suggestionCache.set(resultsKey, suggestion);
			if (suggestion) show(pages, suggestion);
		})();

		return () => controller.abort();
	}, [search, isReady, retryCount]);

	const submit = useCallback(() => {
		const query = normalizeQuery(input);
		setSearch((current) => keepSameSearch(current, { ...current, query, page: 1 }));
	}, [input]);

	// Filters, sort, direction and unique mode apply at once (with any pending text) and reset to page 1.
	const updateOptions = useCallback(
		(patch: SearchOptionsPatch) => {
			const query = normalizeQuery(input);
			setSearch((current) => keepSameSearch(current, { ...current, ...patch, query, page: 1 }));
		},
		[input],
	);

	const applySuggestion = useCallback((suggestion: string) => {
		setInput(suggestion);
		setSearch((current) => keepSameSearch(current, { ...current, query: suggestion, page: 1 }));
	}, []);

	const goToPage = useCallback((page: number) => {
		setSearch((current) => keepSameSearch(current, { ...current, page }));
	}, []);
	const retry = useCallback(() => setRetryCount((count) => count + 1), []);

	return { input, setInput, search, state, submit, updateOptions, applySuggestion, goToPage, retry };
}
