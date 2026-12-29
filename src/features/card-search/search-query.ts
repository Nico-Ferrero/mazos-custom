// Pure query composition for the card search. Scryfall already ignores case and accents,
// so user text is only cleaned of extra whitespace, never folded.

// WUBRG order, then colorless.
export const COLOR_FILTERS = ['W', 'U', 'B', 'R', 'G', 'C'] as const;
export type ColorFilter = (typeof COLOR_FILTERS)[number];
const COLORLESS: ColorFilter = 'C';

export const CARD_TYPE_FILTERS = [
	'creature',
	'instant',
	'sorcery',
	'artifact',
	'enchantment',
	'planeswalker',
	'land',
	'battle',
] as const;
export type CardTypeFilter = (typeof CARD_TYPE_FILTERS)[number];

export const RARITY_FILTERS = ['common', 'uncommon', 'rare', 'mythic'] as const;
export type RarityFilter = (typeof RARITY_FILTERS)[number];

export interface SearchFilters {
	colors: ColorFilter[];
	type: CardTypeFilter | null;
	rarity: RarityFilter | null;
	// Lowercase Scryfall set (expansion) code, e.g. `dsk`.
	set: string | null;
}

export const EMPTY_FILTERS: SearchFilters = { colors: [], type: null, rarity: null, set: null };

// Every Scryfall set code is 2 to 6 lowercase letters or digits (`m21`, `pmei`, `tmh2`).
const SET_CODE_PATTERN = /^[a-z0-9]{2,6}$/;

export function normalizeSetCode(value: string | null | undefined): string | null {
	const code = value?.trim().toLowerCase() ?? '';
	return SET_CODE_PATTERN.test(code) ? code : null;
}

// https://scryfall.com/docs/api/cards/search: `order` and `dir` are request params, not query syntax.
export const SORT_ORDERS = ['edhrec', 'name', 'released', 'cmc'] as const;
export type SortOrder = (typeof SORT_ORDERS)[number];
export const DEFAULT_SORT: SortOrder = 'edhrec';

// `auto` lets the sort keep its natural direction.
export const SORT_DIRECTIONS = ['auto', 'asc', 'desc'] as const;
export type SortDirection = (typeof SORT_DIRECTIONS)[number];
export const DEFAULT_SORT_DIRECTION: SortDirection = 'auto';

export const UNIQUE_MODES = ['cards', 'art'] as const;
export type UniqueMode = (typeof UNIQUE_MODES)[number];
export const DEFAULT_UNIQUE: UniqueMode = 'cards';

export interface SortParams {
	order: SortOrder;
	dir?: 'asc' | 'desc';
}

export function isOneOf<T extends string>(options: readonly T[], value: unknown): value is T {
	return typeof value === 'string' && (options as readonly string[]).includes(value);
}

export function normalizeQuery(text: string): string {
	return text.replace(/\s+/g, ' ').trim();
}

// Canonical WUBRG order; colorless only counts when no real color is selected.
export function normalizeColors(colors: readonly ColorFilter[]): ColorFilter[] {
	const unique = COLOR_FILTERS.filter((color) => colors.includes(color));
	const real = unique.filter((color) => color !== COLORLESS);
	return real.length > 0 ? real : unique;
}

// Colorless and real colors exclude each other: the newest pick wins.
export function toggleColor(previous: readonly ColorFilter[], next: readonly ColorFilter[]): ColorFilter[] {
	const pickedColorless = next.includes(COLORLESS) && !previous.includes(COLORLESS);
	if (pickedColorless) return [COLORLESS];
	return normalizeColors(next.filter((color) => color !== COLORLESS));
}

export function hasActiveFilters({ colors, type, rarity, set }: SearchFilters): boolean {
	return colors.length > 0 || type !== null || rarity !== null || set !== null;
}

export function buildScryfallQuery(text: string, { colors, type, rarity, set }: SearchFilters): string {
	const colorTerm = normalizeColors(colors).join('').toLowerCase();
	const terms = [
		normalizeQuery(text),
		colorTerm && `c:${colorTerm}`,
		type && `t:${type}`,
		rarity && `r:${rarity}`,
		set && `set:${set}`,
	];
	return terms.filter(Boolean).join(' ');
}

// Text without Scryfall operators or quoted phrases: a candidate for typo tolerance.
export function isPlainTextQuery(text: string): boolean {
	const query = normalizeQuery(text);
	return query.length > 0 && !/[:<>="]/.test(query);
}

// Newest first is the natural direction of a release-date sort; Scryfall picks the rest.
export function getSortParams(sort: SortOrder, direction: SortDirection = DEFAULT_SORT_DIRECTION): SortParams {
	if (direction !== 'auto') return { order: sort, dir: direction };
	return sort === 'released' ? { order: sort, dir: 'desc' } : { order: sort };
}
