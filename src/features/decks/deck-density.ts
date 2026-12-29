// How dense the deck view is: roomy rows and tiles, or compact ones so more fits on screen.
export type DeckDensity = 'comfortable' | 'compact';

export const DECK_DENSITY_STORAGE_KEY = 'mazos-custom:deck-density';
export const DEFAULT_DECK_DENSITY: DeckDensity = 'comfortable';

// The slice of Web Storage this module needs, so tests can pass an in-memory one.
export type DensityStorage = Pick<Storage, 'getItem' | 'setItem'>;

function isDeckDensity(value: unknown): value is DeckDensity {
	return value === 'comfortable' || value === 'compact';
}

// The browser's localStorage, or undefined during SSR or when access is blocked.
export function getBrowserStorage(): DensityStorage | undefined {
	try {
		return typeof window === 'undefined' ? undefined : window.localStorage;
	} catch {
		return undefined;
	}
}

export function readDeckDensity(storage: DensityStorage | undefined = getBrowserStorage()): DeckDensity {
	try {
		const stored = storage?.getItem(DECK_DENSITY_STORAGE_KEY);
		return isDeckDensity(stored) ? stored : DEFAULT_DECK_DENSITY;
	} catch {
		return DEFAULT_DECK_DENSITY;
	}
}

export function writeDeckDensity(density: DeckDensity, storage: DensityStorage | undefined = getBrowserStorage()): void {
	try {
		storage?.setItem(DECK_DENSITY_STORAGE_KEY, density);
	} catch {
		// Storage full or blocked: the choice just won't persist.
	}
}
