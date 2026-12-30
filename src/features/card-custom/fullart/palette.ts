import type { ScryfallColor } from '@/core/api/scryfall.types';
import type { DeckCardSnapshot } from '@/features/decks/deck.types';

// Colors of the Full art frame: smoked-glass panels that stay dark enough over any art, with
// the card's colors as luminous jewel-tone accents.

const WUBRG: readonly ScryfallColor[] = ['W', 'U', 'B', 'R', 'G'];

export const ACCENTS = {
	W: '#F1E3B8',
	U: '#58A8E6',
	B: '#B596DA',
	R: '#EE6E4E',
	G: '#62C27A',
	gold: '#E0B95C',
	colorless: '#AEB8C4',
} as const;

const COLOR_NAMES: Record<ScryfallColor, string> = { W: 'white', U: 'blue', B: 'black', R: 'red', G: 'green' };

// Panels: this tint over a blurred copy of the art.
export const PANEL_TINT = { color: '#0C0E13', alpha: 0.78 } as const;
export const TEXT_COLOR = '#F7F4EE';
export const MUTED_TEXT_COLOR = '#D9D4CB';

export interface Accent {
	name: string;
	// One color, or the two colors of a two-color card (drawn as a gradient).
	stops: string[];
}

type ColorCard = Pick<DeckCardSnapshot, 'colors' | 'color_identity' | 'mana_cost'>;

function ordered(colors: Iterable<string>): ScryfallColor[] {
	const set = new Set(colors);
	return WUBRG.filter((color) => set.has(color));
}

// The card's colors; lands (colorless) fall back to their color identity, so a Forest reads green.
export function cardColors(card: ColorCard): ScryfallColor[] {
	if (card.colors?.length) return ordered(card.colors);
	if (!card.colors && card.mana_cost) {
		const fromCost = ordered(card.mana_cost.match(/[WUBRG]/g) ?? []);
		if (fromCost.length) return fromCost;
	}
	return ordered(card.color_identity ?? []);
}

export function getCardAccent(card: ColorCard): Accent {
	const colors = cardColors(card);
	if (colors.length === 0) return { name: 'colorless', stops: [ACCENTS.colorless] };
	if (colors.length === 1) return { name: COLOR_NAMES[colors[0]], stops: [ACCENTS[colors[0]]] };
	if (colors.length === 2) {
		return { name: colors.map((color) => COLOR_NAMES[color]).join('-'), stops: colors.map((color) => ACCENTS[color]) };
	}
	return { name: 'gold', stops: [ACCENTS.gold] };
}

export const RARITY_COLORS: Record<string, string> = {
	common: '#E9E6E1',
	uncommon: '#C3D3E0',
	rare: '#E6C46A',
	mythic: '#F08A3C',
	special: '#C59AE6',
	bonus: '#C59AE6',
};

export function rarityColor(rarity: string | undefined): string {
	return RARITY_COLORS[rarity ?? 'common'] ?? RARITY_COLORS.common;
}

export type StatsBadge = { kind: 'pt' | 'loyalty' | 'defense'; text: string };

export function getStatsBadge(card: Pick<DeckCardSnapshot, 'power' | 'toughness' | 'loyalty' | 'defense'>): StatsBadge | null {
	if (card.power !== undefined && card.toughness !== undefined) return { kind: 'pt', text: `${card.power}/${card.toughness}` };
	if (card.loyalty !== undefined) return { kind: 'loyalty', text: card.loyalty };
	if (card.defense !== undefined) return { kind: 'defense', text: card.defense };
	return null;
}

const BASIC_SUBTYPES: Record<string, string> = { Plains: 'W', Island: 'U', Swamp: 'B', Mountain: 'R', Forest: 'G', Wastes: 'C' };

// A basic land shows one big mana symbol instead of its reminder text.
export function basicLandSymbol(card: Pick<DeckCardSnapshot, 'type_line' | 'oracle_text'>): string | null {
	const type = card.type_line ?? '';
	if (!/\bBasic\b/.test(type) || !/\bLand\b/.test(type)) return null;
	if (card.oracle_text !== undefined && card.oracle_text !== '') {
		return /^\(?\{T\}: Add \{([WUBRGC])\}\.\)?$/.exec(card.oracle_text.trim())?.[1] ?? null;
	}
	const subtype = Object.keys(BASIC_SUBTYPES).find((name) => type.includes(name));
	return subtype ? BASIC_SUBTYPES[subtype] : type.includes('—') ? null : 'C';
}

function channels(hex: string): [number, number, number] {
	const value = hex.replace('#', '');
	return [0, 2, 4].map((at) => parseInt(value.slice(at, at + 2), 16)) as [number, number, number];
}

function toHex(rgb: number[]): string {
	return `#${rgb.map((channel) => Math.round(channel).toString(16).padStart(2, '0')).join('')}`;
}

function luminance(hex: string): number {
	const [r, g, b] = channels(hex).map((channel) => {
		const c = channel / 255;
		return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
	});
	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(a: string, b: string): number {
	const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
	return (light + 0.05) / (dark + 0.05);
}

// The panel color over the brightest possible art: the tint composited over white.
export function worstCasePanelColor(tint: { color: string; alpha: number }): string {
	return toHex(channels(tint.color).map((channel) => channel * tint.alpha + 255 * (1 - tint.alpha)));
}

// `hex` mixed toward black by `amount` (0..1), as an rgb() string.
export function darken(hex: string, amount: number): string {
	return `rgb(${channels(hex)
		.map((channel) => Math.round(channel * (1 - amount)))
		.join(' ')})`;
}

export function withAlpha(hex: string, alpha: number): string {
	return `rgb(${channels(hex).join(' ')} / ${alpha})`;
}
