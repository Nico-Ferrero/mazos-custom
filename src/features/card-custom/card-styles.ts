import type { CardStyle, DeckCard, DeckCardSnapshot } from '@/features/decks/deck.types';
import { getCustomizationSupport, type CustomizationSupport } from './frame-templates';

// Two ways to customize a card: 'original' patches the printed PNG (needs a standard 2015 frame
// it can find its way around), 'fullart' redraws the whole card on this app's own frame.

export type StyleSupport = { supported: true } | { supported: false; reason: string };

type StyleCard = Pick<
	DeckCardSnapshot,
	'frame' | 'layout' | 'type_line' | 'full_art' | 'border_color' | 'frame_effects'
>;

// Frame effects that replace the standard frame the original renderer is calibrated for.
const NONSTANDARD_FRAME_EFFECTS: Record<string, string> = {
	showcase: 'showcase',
	extendedart: 'extended-art',
	inverted: 'inverted-frame',
	etched: 'etched',
};

function nonstandardPrinting(card: StyleCard): string | undefined {
	if (card.full_art) return 'full-art';
	if (card.border_color === 'borderless') return 'borderless';
	const effect = card.frame_effects?.find((name) => name in NONSTANDARD_FRAME_EFFECTS);
	return effect ? NONSTANDARD_FRAME_EFFECTS[effect] : undefined;
}

export function getOriginalStyleSupport(card: StyleCard): CustomizationSupport {
	const printing = nonstandardPrinting(card);
	if (printing) {
		return {
			supported: false,
			reason: `This ${printing} printing has no standard frame to patch, so only Full art is available.`,
		};
	}
	return getCustomizationSupport(card);
}

export function isOriginalStyleSupported(card: StyleCard): StyleSupport {
	const support = getOriginalStyleSupport(card);
	return support.supported ? { supported: true } : support;
}

export function getFullArtSupport(card: StyleCard): StyleSupport {
	if (card.type_line?.includes('Battle')) return { supported: false, reason: 'Battle cards are not supported in Full art yet.' };
	if (card.layout !== 'normal') {
		return { supported: false, reason: `Full art does not support the ${card.layout ?? 'unknown'} layout yet.` };
	}
	return { supported: true };
}

export function getStyleSupport(card: StyleCard, style: CardStyle): StyleSupport {
	return style === 'original' ? isOriginalStyleSupported(card) : getFullArtSupport(card);
}

export function getDefaultCardStyle(card: StyleCard): CardStyle | null {
	if (isOriginalStyleSupported(card).supported) return 'original';
	if (getFullArtSupport(card).supported) return 'fullart';
	return null;
}

export function isCustomizable(card: StyleCard): boolean {
	return getDefaultCardStyle(card) !== null;
}

// The style a deck card is drawn in: its chosen one while supported, else whichever works.
export function resolveCardStyle(card: Pick<DeckCard, 'card' | 'style'>): CardStyle | null {
	if (card.style && getStyleSupport(card.card, card.style).supported) return card.style;
	return getDefaultCardStyle(card.card);
}
