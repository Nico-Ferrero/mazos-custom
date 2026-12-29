import { SEARCH_PATH } from './search-url';

// Remembers the last search of this tab so the card page can link back to it.
export const LAST_SEARCH_STORAGE_KEY = 'mazos-custom:last-search';

// The slice of Web Storage this module needs, so tests can pass an in-memory one.
export type LastSearchStorage = Pick<Storage, 'getItem' | 'setItem'>;

// Only same-site search URLs are accepted, so a tampered value can never send the user elsewhere.
function isSearchHref(href: unknown): href is string {
	return typeof href === 'string' && (href === SEARCH_PATH || href.startsWith(`${SEARCH_PATH}?`));
}

// The tab's sessionStorage, or undefined during SSR or when access is blocked.
export function getSessionStorage(): LastSearchStorage | undefined {
	try {
		return typeof window === 'undefined' ? undefined : window.sessionStorage;
	} catch {
		return undefined;
	}
}

export function saveLastSearch(href: string, storage: LastSearchStorage | undefined = getSessionStorage()): void {
	if (!isSearchHref(href)) return;
	try {
		storage?.setItem(LAST_SEARCH_STORAGE_KEY, href);
	} catch {
		// Storage full or blocked: the back link just falls back to a blank search.
	}
}

export function readLastSearchHref(storage: LastSearchStorage | undefined = getSessionStorage()): string {
	try {
		const stored = storage?.getItem(LAST_SEARCH_STORAGE_KEY);
		return isSearchHref(stored) ? stored : SEARCH_PATH;
	} catch {
		return SEARCH_PATH;
	}
}
