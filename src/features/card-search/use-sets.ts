import { useCallback, useEffect, useState } from 'react';
import type { ScryfallSet } from '@/core/api/scryfall.types';
import { scryfallApi, spaceScryfallRequest } from '@/core/api/scryfall.client';
import { createSetsLoader, getSetsStorage } from './sets';

// One loader per page load: every component asking for sets shares a single request.
const loadSets = createSetsLoader({
	api: scryfallApi,
	storage: getSetsStorage(),
	space: () => spaceScryfallRequest(new AbortController().signal),
});

export type SetsState = { status: 'loading' } | { status: 'error' } | { status: 'success'; sets: ScryfallSet[] };

// Starts as loading on the server and the first client render, so hydration markup matches.
export function useSets() {
	const [state, setState] = useState<SetsState>({ status: 'loading' });
	const [attempt, setAttempt] = useState(0);

	useEffect(() => {
		let active = true;
		setState({ status: 'loading' });
		loadSets()
			.then((sets) => active && setState({ status: 'success', sets }))
			.catch(() => active && setState({ status: 'error' }));
		return () => {
			active = false;
		};
	}, [attempt]);

	const retry = useCallback(() => setAttempt((count) => count + 1), []);
	return { state, retry };
}
