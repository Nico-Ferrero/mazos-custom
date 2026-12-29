import { useEffect, useState } from 'react';
import { scryfallApi, spaceScryfallRequest } from '@/core/api/scryfall.client';
import { createLruCache } from '@/shared/lib/lru-cache';
import { fetchAutocomplete, getAutocompleteKey, splitMatch } from './autocomplete';

// Shorter than the search debounce: suggestions should feel immediate.
const DEBOUNCE_MS = 150;

// Shared by every field on the page; names for a prefix do not change during a visit.
const suggestionsCache = createLruCache<string, string[]>(100);

interface Loaded {
	key: string;
	names: string[];
}

// Card name suggestions for the typed text. While a new prefix loads, the previous names
// that still match stay visible, so the list narrows instead of flickering.
export function useAutocomplete(text: string, enabled = true): string[] {
	const key = enabled ? getAutocompleteKey(text) : null;
	const [loaded, setLoaded] = useState<Loaded | null>(null);

	useEffect(() => {
		if (key === null) return;
		const cached = suggestionsCache.get(key);
		if (cached) {
			setLoaded({ key, names: cached });
			return;
		}

		const controller = new AbortController();
		const timer = setTimeout(async () => {
			try {
				await spaceScryfallRequest(controller.signal);
				const names = await fetchAutocomplete(scryfallApi, key, controller.signal);
				suggestionsCache.set(key, names);
				setLoaded({ key, names });
			} catch {
				// Aborted: a newer text took over.
			}
		}, DEBOUNCE_MS);

		return () => {
			clearTimeout(timer);
			controller.abort();
		};
	}, [key]);

	if (key === null || loaded === null) return [];
	if (loaded.key === key) return loaded.names;
	return loaded.names.filter((name) => splitMatch(name, text).match !== '');
}
