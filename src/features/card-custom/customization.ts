import { getDeckCardKey } from '@/features/decks/deck-images';
import type { ArtCrop, DeckCard, DeckCardSnapshot } from '@/features/decks/deck.types';
import { resolveCardStyle } from './card-styles';
import { withBase } from '@/shared/lib/paths';

export function isCustomized(
	card: Pick<DeckCard, 'customName' | 'customSubtypes' | 'custom' | 'style' | 'cardArtCrop'>,
): boolean {
	// Empty subtypes are a customization too: they remove the printed ones.
	return Boolean(card.customName || card.custom || card.style || card.cardArtCrop) || card.customSubtypes !== undefined;
}

function cropKey(crop: ArtCrop): string {
	return `${crop.x},${crop.y},${crop.zoom}`;
}

// Identifies one rendering of a customized card; null for an original card.
export function getCustomizationKey(card: DeckCard): string | null {
	if (!isCustomized(card)) return null;
	const style = resolveCardStyle(card) ?? 'none';
	const art = card.custom ? `${card.custom.artworkId}@${cropKey(card.custom.crop)}` : '';
	const cardArt = style === 'fullart' && !card.custom && card.cardArtCrop ? `card@${cropKey(card.cardArtCrop)}` : '';
	const subtypes = card.customSubtypes === undefined ? '' : `—${card.customSubtypes}`;
	return `${getDeckCardKey(card)}|${style}|${card.customName ?? ''}|${subtypes}|${art}${cardArt}`;
}

// The image the customization is drawn over: Scryfall's full-resolution PNG when available.
export function getBaseImageUrl(card: DeckCardSnapshot): string | undefined {
	const uris = card.image_uris;
	return uris?.png || uris?.large || undefined;
}

export function getCardEditorHref(deckId: string, cardKey: string, base?: string): string {
	const query = new URLSearchParams({ deck: deckId, card: cardKey });
	return withBase(`/card/edit?${query}`, base);
}

export function readCardEditorParams(search: string): { deckId: string; cardKey: string } | null {
	const params = new URLSearchParams(search);
	const deckId = params.get('deck');
	const cardKey = params.get('card');
	return deckId && cardKey ? { deckId, cardKey } : null;
}

export const MAX_ARTWORK_BYTES = 15 * 1024 * 1024;
// Longest side kept in storage; larger uploads are downscaled before saving.
export const MAX_ARTWORK_SIDE = 2500;

export function validateArtworkFile(file: { type: string; size: number }): string | null {
	if (!file.type.startsWith('image/')) return 'Choose an image file (JPEG, PNG, WebP…).';
	if (file.size > MAX_ARTWORK_BYTES) return 'The image is larger than 15 MB.';
	return null;
}

export function fitWithin(width: number, height: number, maxSide: number) {
	const longest = Math.max(width, height);
	if (longest <= maxSide) return { width, height, scaled: false };
	const factor = maxSide / longest;
	return { width: Math.round(width * factor), height: Math.round(height * factor), scaled: true };
}
