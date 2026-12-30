import type { ScryfallImageUris } from '@/core/api/scryfall.types';
import { isCustomized } from '@/features/card-custom/customization';
import { isCustomizable } from '@/features/card-custom/card-styles';
import { getDeckCardKey } from '@/features/decks/deck-images';
import { DECK_SECTIONS, type DeckCard } from '@/features/decks/deck.types';

// Scryfall's `large` JPEG (672 × 936, ~270 dpi at card size, ~200 KB) is the default;
// `png` (745 × 1040, ~300 dpi, ~1 MB) is the high-quality option.
export type PrintQuality = 'standard' | 'high';
export type ImageFormat = 'jpg' | 'png';

export interface PrintOptions {
	skipBasicLands: boolean;
	includeSideboard: boolean;
	quality: PrintQuality;
}

export type PrintSource =
	| { kind: 'image'; url: string; format: ImageFormat }
	| { kind: 'custom'; card: DeckCard; format: ImageFormat }
	| { kind: 'missing' };

// One physical card on the sheet.
export interface PrintItem {
	name: string;
	// Copies of the same image share it, so it is fetched and embedded once.
	imageKey: string;
	source: PrintSource;
	// Small image for the on-screen sheet preview.
	thumbnailUrl?: string;
}

export function isBasicLand(card: DeckCard): boolean {
	const typeLine = card.card.type_line ?? card.card.card_faces?.[0]?.type_line ?? '';
	return /\bBasic\b.*\bLand\b/.test(typeLine);
}

function imageSource(uris: ScryfallImageUris | undefined, quality: PrintQuality): PrintSource {
	const url = quality === 'high' ? uris?.png || uris?.large : uris?.large || uris?.png;
	if (!url) return { kind: 'missing' };
	return { kind: 'image', url, format: url === uris?.png ? 'png' : 'jpg' };
}

// The faces printed for one copy of a deck card: one, or each face of a double-faced card.
function cardFaces(card: DeckCard, quality: PrintQuality): PrintItem[] {
	const format: ImageFormat = quality === 'high' ? 'png' : 'jpg';
	const key = getDeckCardKey(card);
	if (isCustomized(card) && isCustomizable(card.card)) {
		return [{ name: card.customName ?? card.name, imageKey: `custom:${key}:${format}`, source: { kind: 'custom', card, format } }];
	}
	const faces = card.card.card_faces;
	if (!card.card.image_uris && faces?.some((face) => face.image_uris)) {
		return faces.map((face, index) => ({
			name: face.name,
			imageKey: `${card.scryfallId}:${index}:${format}`,
			source: imageSource(face.image_uris, quality),
			thumbnailUrl: face.image_uris?.normal,
		}));
	}
	return [
		{
			name: card.customName ?? card.name,
			imageKey: `${card.scryfallId}:0:${format}`,
			source: imageSource(card.card.image_uris, quality),
			thumbnailUrl: card.card.image_uris?.normal,
		},
	];
}

function selectCards(cards: DeckCard[], options: Pick<PrintOptions, 'skipBasicLands' | 'includeSideboard'>): DeckCard[] {
	const sections = options.includeSideboard ? DECK_SECTIONS : DECK_SECTIONS.filter((section) => section !== 'sideboard');
	return sections.flatMap((section) =>
		cards.filter((card) => card.section === section && !(options.skipBasicLands && isBasicLand(card))),
	);
}

// Every card to print, in order: commander, main, then (optionally) sideboard; copies expanded.
export function buildPrintList(cards: DeckCard[], options: PrintOptions): PrintItem[] {
	return selectCards(cards, options).flatMap((card) => {
		const faces = cardFaces(card, options.quality);
		return Array.from({ length: card.quantity }, () => faces).flat();
	});
}

export function countPrintCards(cards: DeckCard[], options: PrintOptions): number {
	return buildPrintList(cards, options).length;
}
