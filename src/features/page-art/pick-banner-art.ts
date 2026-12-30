export interface PickStorage {
	getItem(key: string): string | null;
	setItem(key: string, value: string): void;
}

// Picks which pool entry a banner shows on this visit, avoiding the one shown last time.
// It runs in the browser as an inline script: PageBanner embeds its source, so it must stay
// self-contained (no imports, no helpers outside the function body).
export function pickBannerIndex(
	length: number,
	key: string,
	random: () => number = Math.random,
	storage?: PickStorage,
): number {
	if (length <= 1) return 0;

	let previous = -1;
	try {
		const stored = Number.parseInt(storage?.getItem(key) ?? '', 10);
		if (Number.isInteger(stored) && stored >= 0 && stored < length) previous = stored;
	} catch {
		// Storage can be blocked (privacy settings): fall back to a plain random pick.
	}

	const choices = previous === -1 ? length : length - 1;
	let index = Math.min(Math.floor(random() * choices), choices - 1);
	if (previous !== -1 && index >= previous) index += 1;

	try {
		storage?.setItem(key, String(index));
	} catch {
		// Same as above: remembering the pick is optional.
	}
	return index;
}
