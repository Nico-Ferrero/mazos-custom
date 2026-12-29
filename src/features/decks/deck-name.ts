export const DECK_NAME_MAX_LENGTH = 80;

export type DeckNameResult = { ok: true; name: string } | { ok: false; error: string };

// Normalizes a user-typed deck name (trim + single spaces) and checks it is usable.
export function validateDeckName(raw: string): DeckNameResult {
	const name = raw.trim().replace(/\s+/g, ' ');
	if (name.length === 0) return { ok: false, error: 'Enter a deck name.' };
	if (name.length > DECK_NAME_MAX_LENGTH) {
		return { ok: false, error: `Use ${DECK_NAME_MAX_LENGTH} characters or fewer.` };
	}
	return { ok: true, name };
}
