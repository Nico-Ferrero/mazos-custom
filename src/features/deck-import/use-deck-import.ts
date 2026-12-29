import { withBase } from '@/shared/lib/paths';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { HttpError } from '@/core/api/http.client';
import { scryfallApi, spaceScryfallRequest } from '@/core/api/scryfall.client';
import { findFuzzySuggestion } from '@/features/card-search/search-cards';
import { createDeck } from '@/features/decks/deck-repository';
import type { DeckCard } from '@/features/decks/deck.types';
import { summarizeDeckList } from './deck-list-summary';
import { parseDeckList, replaceCardName } from './parse-deck-list';
import { resolveCards, type ResolveProgress } from './resolve-cards';

export const DEFAULT_DECK_NAME = 'Imported deck';
// Each suggestion is one more request: only look some up.
const MAX_SUGGESTIONS = 10;

export interface MissingCard {
	name: string;
	suggestion?: string;
}

export type DeckImportState =
	| { status: 'idle' }
	| { status: 'resolving'; progress: ResolveProgress }
	| { status: 'suggesting' }
	| { status: 'review'; resolved: DeckCard[]; missing: MissingCard[] }
	| { status: 'saving' }
	| { status: 'error'; message: string };

function describeError(error: unknown): string {
	if (error instanceof HttpError) {
		return `Scryfall answered with an error (HTTP ${error.status}). Try again in a moment.`;
	}
	return 'Scryfall did not respond. Check your connection and try again.';
}

async function findSuggestions(names: string[], signal: AbortSignal): Promise<MissingCard[]> {
	const missing: MissingCard[] = [];
	for (const [index, name] of names.entries()) {
		if (index >= MAX_SUGGESTIONS) {
			missing.push({ name });
			continue;
		}
		await spaceScryfallRequest(signal);
		const suggestion = await findFuzzySuggestion(scryfallApi, name, signal).catch((error: unknown) => {
			if (signal.aborted) throw error;
			return null;
		});
		missing.push(suggestion ? { name, suggestion } : { name });
	}
	return missing;
}

export function useDeckImport() {
	const [deckName, setDeckName] = useState(DEFAULT_DECK_NAME);
	const [text, setText] = useState('');
	const [state, setState] = useState<DeckImportState>({ status: 'idle' });
	const controllerRef = useRef<AbortController | null>(null);

	const parsed = useMemo(() => parseDeckList(text), [text]);
	const summary = useMemo(() => summarizeDeckList(parsed), [parsed]);

	useEffect(() => () => controllerRef.current?.abort(), []);

	const save = useCallback(
		async (cards: DeckCard[]) => {
			setState({ status: 'saving' });
			try {
				const deck = await createDeck({ name: deckName.trim() || DEFAULT_DECK_NAME, cards });
				window.location.assign(withBase(`/deck?id=${encodeURIComponent(deck.id)}`));
			} catch {
				setState({ status: 'error', message: 'The deck could not be saved in this browser. Try again.' });
			}
		},
		[deckName],
	);

	const submit = useCallback(async () => {
		if (parsed.entries.length === 0) return;
		controllerRef.current?.abort();
		const controller = new AbortController();
		controllerRef.current = controller;
		const { signal } = controller;

		try {
			const { resolved, notFound } = await resolveCards(parsed.entries, {
				api: scryfallApi,
				space: spaceScryfallRequest,
				signal,
				onProgress: (progress) => setState({ status: 'resolving', progress }),
			});
			if (signal.aborted) return;
			if (notFound.length === 0) {
				await save(resolved);
				return;
			}
			setState({ status: 'suggesting' });
			const missing = await findSuggestions(notFound, signal);
			if (!signal.aborted) setState({ status: 'review', resolved, missing });
		} catch (error) {
			if (!signal.aborted) setState({ status: 'error', message: describeError(error) });
		}
	}, [parsed.entries, save]);

	const importAnyway = useCallback(() => {
		if (state.status === 'review') void save(state.resolved);
	}, [save, state]);

	// Editing the list invalidates a pending review.
	const updateText = useCallback((value: string) => {
		setText(value);
		setState((current) => (current.status === 'review' ? { status: 'idle' } : current));
	}, []);

	const applySuggestion = useCallback(
		(from: string, to: string) => updateText(replaceCardName(text, from, to)),
		[text, updateText],
	);

	const isWorking = state.status === 'resolving' || state.status === 'suggesting' || state.status === 'saving';

	return {
		deckName,
		setDeckName,
		text,
		setText: updateText,
		parsed,
		summary,
		state,
		isWorking,
		submit,
		importAnyway,
		applySuggestion,
	};
}
