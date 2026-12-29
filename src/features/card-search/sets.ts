import type { HttpClient } from '@/core/api/http.client';
import type { ScryfallList, ScryfallSet } from '@/core/api/scryfall.types';

// Every Scryfall set (~1,000), for the expansion filter. The full response is ~600 KB, so only the
// fields the UI needs are kept, in memory and in sessionStorage for a day.
export const SETS_STORAGE_KEY = 'mazos-custom:sets';
export const SETS_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
// Rendering ~1,000 options at once makes typing sluggish; the list asks for more letters instead.
export const SET_RESULTS_LIMIT = 100;

export type SetsStorage = Pick<Storage, 'getItem' | 'setItem'>;

interface StoredSets {
	savedAt: number;
	sets: ScryfallSet[];
}

// The tab's sessionStorage, or undefined during SSR or when access is blocked.
export function getSetsStorage(): SetsStorage | undefined {
	try {
		return typeof window === 'undefined' ? undefined : window.sessionStorage;
	} catch {
		return undefined;
	}
}

// Newest first; the few sets without a date go last.
export function sortSets(sets: readonly ScryfallSet[]): ScryfallSet[] {
	return [...sets].sort((a, b) => {
		if (a.released_at !== b.released_at) {
			if (!a.released_at) return 1;
			if (!b.released_at) return -1;
			return a.released_at < b.released_at ? 1 : -1;
		}
		return a.name.localeCompare(b.name, 'en');
	});
}

function pickFields(set: ScryfallSet): ScryfallSet {
	const { code, name, set_type, released_at, icon_svg_uri, card_count, digital, parent_set_code } = set;
	return { code, name, set_type, released_at, icon_svg_uri, card_count, digital, parent_set_code };
}

function isStoredSets(value: unknown): value is StoredSets {
	if (typeof value !== 'object' || value === null) return false;
	const { savedAt, sets } = value as Partial<StoredSets>;
	return typeof savedAt === 'number' && Array.isArray(sets);
}

// Sets saved earlier in this tab, if still fresh. Synchronous, so pages can use them without a request.
export function readCachedSets(
	storage: SetsStorage | undefined = getSetsStorage(),
	now: number = Date.now(),
): ScryfallSet[] | null {
	try {
		const raw = storage?.getItem(SETS_STORAGE_KEY);
		if (!raw) return null;
		const stored: unknown = JSON.parse(raw);
		if (!isStoredSets(stored) || now - stored.savedAt > SETS_CACHE_TTL_MS) return null;
		return sortSets(stored.sets);
	} catch {
		return null;
	}
}

function writeCachedSets(sets: ScryfallSet[], storage: SetsStorage | undefined, now: number): void {
	try {
		storage?.setItem(SETS_STORAGE_KEY, JSON.stringify({ savedAt: now, sets } satisfies StoredSets));
	} catch {
		// Storage full or blocked: the list is simply fetched again next visit.
	}
}

interface SetsLoaderOptions {
	api: HttpClient;
	storage?: SetsStorage;
	now?: () => number;
	// Waits for a free slot under Scryfall's rate limit.
	space?: () => Promise<void>;
}

// Returns a function that resolves the set list at most once per page load. A failure is not
// remembered, so a later call retries. The request is shared, so no single caller can abort it.
export function createSetsLoader({ api, storage, now = Date.now, space }: SetsLoaderOptions): () => Promise<ScryfallSet[]> {
	let pending: Promise<ScryfallSet[]> | null = null;

	async function load(): Promise<ScryfallSet[]> {
		const cached = readCachedSets(storage, now());
		if (cached) return cached;
		await space?.();
		const list = await api.get<ScryfallList<ScryfallSet>>('/sets');
		const sets = sortSets(list.data.map(pickFields));
		writeCachedSets(sets, storage, now());
		return sets;
	}

	return () => {
		pending ??= load().catch((error: unknown) => {
			pending = null;
			throw error;
		});
		return pending;
	};
}

function fold(text: string): string {
	return text
		.normalize('NFD')
		.replace(/\p{Diacritic}/gu, '')
		.toLowerCase();
}

// Matches by name (ignoring case and accents) or code; an exact code match comes first.
// `total` counts every match so the UI can tell when the list was cut at `limit`.
export function filterSets(
	sets: readonly ScryfallSet[],
	query: string,
	limit = SET_RESULTS_LIMIT,
): { items: ScryfallSet[]; total: number } {
	const needle = fold(query.trim());
	const matches = needle
		? sets.filter((set) => set.code === needle || fold(set.name).includes(needle) || set.code.startsWith(needle))
		: [...sets];
	const exact = matches.findIndex((set) => set.code === needle);
	if (exact > 0) matches.unshift(...matches.splice(exact, 1));
	return { items: matches.slice(0, limit), total: matches.length };
}

export function findSet(sets: readonly ScryfallSet[], code: string | null | undefined): ScryfallSet | undefined {
	return code ? sets.find((set) => set.code === code) : undefined;
}
