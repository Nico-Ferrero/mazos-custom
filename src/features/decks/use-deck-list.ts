import { useCallback, useEffect, useRef, useState } from 'react';
import { listDecks } from './deck-repository';
import { summarizeDeck, type DeckSummary } from './deck-summary';

export type DeckListState =
	| { status: 'loading' }
	| { status: 'error' }
	| { status: 'success'; decks: DeckSummary[] };

// Loads the saved decks (most recently updated first). Only the latest request may
// set state, and nothing is set after unmount.
export function useDeckList() {
	const [state, setState] = useState<DeckListState>({ status: 'loading' });
	const requestRef = useRef(0);

	const load = useCallback(() => {
		const request = ++requestRef.current;
		const isCurrent = () => request === requestRef.current;
		listDecks()
			.then((decks) => isCurrent() && setState({ status: 'success', decks: decks.map(summarizeDeck) }))
			.catch(() => isCurrent() && setState({ status: 'error' }));
	}, []);

	const reload = useCallback(() => {
		setState({ status: 'loading' });
		load();
	}, [load]);

	useEffect(() => {
		load();
		return () => {
			// Invalidate any request still in flight.
			requestRef.current += 1;
		};
	}, [load]);

	// Refresh without flashing the loading state (e.g. after adding a deck).
	return { state, reload, refresh: load };
}
