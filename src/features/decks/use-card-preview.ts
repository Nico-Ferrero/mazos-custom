import { useEffect, useState } from 'react';
import { scryfallApi, spaceScryfallRequest } from '@/core/api/scryfall.client';
import type { ScryfallCard } from '@/core/api/scryfall.types';
import { createCardPreviewLoader } from './card-preview';

export type CardPreviewState =
	| { status: 'loading' }
	| { status: 'not-found' }
	| { status: 'error' }
	| { status: 'success'; card: ScryfallCard };

// Shared by every preview on the page, so a card loads once per visit.
const loader = createCardPreviewLoader({ api: scryfallApi, space: spaceScryfallRequest });

function fromCache(id: string): CardPreviewState {
	const cached = loader.peek(id);
	if (cached === undefined) return { status: 'loading' };
	return cached ? { status: 'success', card: cached } : { status: 'not-found' };
}

// Loads the full card while the preview is mounted (i.e. open); closing it aborts the request.
export function useCardPreview(id: string): CardPreviewState {
	const [state, setState] = useState<CardPreviewState>(() => fromCache(id));

	useEffect(() => {
		const initial = fromCache(id);
		setState(initial);
		if (initial.status !== 'loading') return;

		const controller = new AbortController();
		loader
			.load(id, controller.signal)
			.then((card) => {
				if (!controller.signal.aborted) setState(card ? { status: 'success', card } : { status: 'not-found' });
			})
			.catch(() => {
				if (!controller.signal.aborted) setState({ status: 'error' });
			});
		return () => controller.abort();
	}, [id]);

	return state;
}
