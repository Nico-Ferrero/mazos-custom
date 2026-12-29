import type { HttpClient } from '@/core/api/http.client';
import type { ScryfallCatalog } from '@/core/api/scryfall.types';
import { isPlainTextQuery, normalizeQuery } from './search-query';

// Scryfall returns up to 20 names; a short list is easier to scan under a search field.
export const MAX_SUGGESTIONS = 8;
// https://scryfall.com/docs/api/cards/autocomplete: shorter text always answers an empty catalog.
const MIN_AUTOCOMPLETE_LENGTH = 2;

// Cache key for a text, or null when Scryfall cannot complete it (too short or query syntax).
// Autocomplete ignores case, so the key does too.
export function getAutocompleteKey(text: string): string | null {
	const query = normalizeQuery(text);
	if (query.length < MIN_AUTOCOMPLETE_LENGTH || !isPlainTextQuery(query)) return null;
	return query.toLowerCase();
}

function isCatalog(body: unknown): body is ScryfallCatalog {
	return (
		typeof body === 'object' &&
		body !== null &&
		(body as { object?: unknown }).object === 'catalog' &&
		Array.isArray((body as { data?: unknown }).data)
	);
}

// Suggestions are a nicety: any failure answers no suggestions. Aborts are rethrown so a
// caller can tell a stale request from an empty answer.
export async function fetchAutocomplete(api: HttpClient, text: string, signal?: AbortSignal): Promise<string[]> {
	if (getAutocompleteKey(text) === null) return [];
	try {
		const body = await api.get<unknown>('/cards/autocomplete', { query: { q: normalizeQuery(text) }, signal });
		if (!isCatalog(body)) return [];
		return body.data.filter((name): name is string => typeof name === 'string').slice(0, MAX_SUGGESTIONS);
	} catch (error) {
		if (signal?.aborted) throw error;
		return [];
	}
}

export interface MatchParts {
	before: string;
	match: string;
	after: string;
}

// Folds one character for matching: no case, no accents. May change the length (e.g. "İ").
function fold(text: string): string {
	return text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
}

// Splits a name around the first match of the typed text, ignoring case and accents,
// so the matched part can be highlighted.
export function splitMatch(name: string, text: string): MatchParts {
	const needle = fold(normalizeQuery(text));
	const noMatch = { before: name, match: '', after: '' };
	if (!needle) return noMatch;

	// Fold per character and remember where each folded character came from.
	// `starts[i]` / `ends[i]`: span in `name` of the character that produced folded unit i.
	let folded = '';
	const starts: number[] = [];
	const ends: number[] = [];
	let offset = 0;
	for (const char of name) {
		const piece = fold(char);
		folded += piece;
		for (let i = 0; i < piece.length; i++) {
			starts.push(offset);
			ends.push(offset + char.length);
		}
		offset += char.length;
	}

	const start = folded.indexOf(needle);
	if (start === -1) return noMatch;
	const from = starts[start] ?? 0;
	const to = ends[start + needle.length - 1] ?? name.length;
	return { before: name.slice(0, from), match: name.slice(from, to), after: name.slice(to) };
}

// `!"Name"` is Scryfall's exact-name search. Quotes inside a name cannot be escaped there.
export function toExactNameQuery(name: string): string {
	return `!"${normalizeQuery(name.replace(/"/g, ''))}"`;
}
