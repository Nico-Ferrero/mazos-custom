import type { DeckCardSnapshot } from '@/features/decks/deck.types';
import { loadImage } from '../render-card';
import type { FullArtAssets } from './render-fullart';
import { getFullArtSymbolCodes, loadFullArtFonts } from './render-fullart';
import { loadManaSymbol, loadSetIcon } from './svg-images';

// Everything the Full art renderer draws besides the uploaded artwork. Failures degrade
// gracefully: no card art draws a colored backdrop, a missing symbol a plain disc.
export async function loadFullArtAssets(
	card: DeckCardSnapshot,
	{ cardArt = true, signal }: { cardArt?: boolean; signal?: AbortSignal } = {},
): Promise<FullArtAssets> {
	const codes = getFullArtSymbolCodes(card);
	const artUrl = card.image_uris?.art_crop;
	const [art, symbols, setIcon] = await Promise.all([
		cardArt && artUrl ? loadImage(artUrl, signal).catch(() => null) : null,
		Promise.all(codes.map(async (code) => [code, await loadManaSymbol(code)] as const)),
		loadSetIcon(card.set),
		loadFullArtFonts(),
	]);
	signal?.throwIfAborted();
	return { cardArt: art, symbols: new Map(symbols), setIcon };
}
