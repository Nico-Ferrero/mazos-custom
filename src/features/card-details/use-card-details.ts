import { useCallback, useEffect, useState } from 'react';
import { scryfallApi } from '@/core/api/scryfall.client';
import type { ScryfallCard } from '@/core/api/scryfall.types';
import { SCRYFALL_REQUEST_DELAY_MS } from '@/core/config';
import { fetchCard, fetchPrints, parseCardId } from './card-details';

export type CardState =
	| { status: 'loading' }
	| { status: 'not-found' }
	| { status: 'error' }
	| { status: 'success'; card: ScryfallCard };

export type PrintsState =
	| { status: 'idle' }
	| { status: 'loading' }
	| { status: 'error' }
	| { status: 'success'; prints: ScryfallCard[] };

const SITE_NAME = 'Mazos Custom';

function wait(ms: number, signal: AbortSignal): Promise<void> {
	return new Promise((resolve, reject) => {
		const timer = setTimeout(resolve, ms);
		signal.addEventListener('abort', () => {
			clearTimeout(timer);
			reject(signal.reason);
		});
	});
}

// Resolves the card from ?id= after hydration, then its other printings: two requests per page view.
export function useCardDetails() {
	const [cardState, setCardState] = useState<CardState>({ status: 'loading' });
	const [printsState, setPrintsState] = useState<PrintsState>({ status: 'idle' });
	const [attempt, setAttempt] = useState(0);

	useEffect(() => {
		const id = parseCardId(window.location.search);
		if (!id) {
			setCardState({ status: 'not-found' });
			return;
		}

		const controller = new AbortController();
		const { signal } = controller;
		setCardState({ status: 'loading' });
		setPrintsState({ status: 'idle' });

		(async () => {
			let card: ScryfallCard | null;
			try {
				card = await fetchCard(scryfallApi, id, signal);
			} catch {
				if (!signal.aborted) setCardState({ status: 'error' });
				return;
			}
			if (signal.aborted) return;
			if (!card) {
				setCardState({ status: 'not-found' });
				return;
			}

			setCardState({ status: 'success', card });
			document.title = `${card.name} · ${SITE_NAME}`;
			setPrintsState({ status: 'loading' });

			try {
				// Keep the two calls spaced out to respect Scryfall's rate limit.
				await wait(SCRYFALL_REQUEST_DELAY_MS, signal);
				const prints = await fetchPrints(scryfallApi, card, signal);
				if (!signal.aborted) setPrintsState({ status: 'success', prints });
			} catch {
				if (!signal.aborted) setPrintsState({ status: 'error' });
			}
		})();

		return () => controller.abort();
	}, [attempt]);

	const retry = useCallback(() => setAttempt((value) => value + 1), []);

	return { cardState, printsState, retry };
}
