import { useEffect, useState } from 'react';
import type { DeckCard } from '@/features/decks/deck.types';
import { getCustomizationKey } from './customization';
import { acquireCustomCardImage, releaseCustomCardImage } from './custom-card-images';

export type CustomCardImageState =
	| { status: 'original' }
	| { status: 'loading' }
	| { status: 'ready'; url: string }
	| { status: 'error' };

// The rendered image of a customized card ('original' for cards without customization).
export function useCustomCardImage(card: DeckCard): CustomCardImageState {
	const key = getCustomizationKey(card);
	const [state, setState] = useState<{ key: string | null; value: CustomCardImageState }>({
		key,
		value: key ? { status: 'loading' } : { status: 'original' },
	});

	useEffect(() => {
		const handle = acquireCustomCardImage(card);
		if (!handle) return;
		let active = true;
		handle.url.then(
			(url) => active && setState({ key: handle.key, value: { status: 'ready', url } }),
			() => active && setState({ key: handle.key, value: { status: 'error' } }),
		);
		return () => {
			active = false;
			releaseCustomCardImage(handle.key);
		};
		// The key captures everything about the card that changes the render.
	}, [key]);

	if (!key) return { status: 'original' };
	return state.key === key ? state.value : { status: 'loading' };
}
