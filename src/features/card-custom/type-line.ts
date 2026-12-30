// A type line is "<base type> — <subtypes>". Only the subtypes can be customized: the base type
// (supertypes and card types) decides how the card plays, so it always stays as printed.

export const TYPE_SEPARATOR = ' — ';
export const MAX_SUBTYPES_LENGTH = 40;

export interface TypeLineParts {
	base: string;
	subtypes: string;
}

export function splitTypeLine(typeLine: string | undefined): TypeLineParts {
	const value = typeLine ?? '';
	const at = value.indexOf('—');
	if (at < 0) return { base: value.trim(), subtypes: '' };
	return { base: value.slice(0, at).trim(), subtypes: value.slice(at + 1).trim() };
}

export function normalizeSubtypes(value: string): string {
	return value.trim().replace(/\s+/g, ' ');
}

export function buildTypeLine(base: string, subtypes: string): string {
	const normalized = normalizeSubtypes(subtypes);
	return normalized ? `${base}${TYPE_SEPARATOR}${normalized}` : base;
}

// The type line as printed on the proxy: undefined subtypes keep the original.
export function getCustomTypeLine(typeLine: string | undefined, customSubtypes: string | undefined): string {
	if (customSubtypes === undefined) return typeLine ?? '';
	return buildTypeLine(splitTypeLine(typeLine).base, customSubtypes);
}

export function validateSubtypes(value: string): string | null {
	const normalized = normalizeSubtypes(value);
	if (/[—–]/.test(normalized)) return 'Leave out the dash: it is added before the subtypes automatically.';
	if (normalized.length > MAX_SUBTYPES_LENGTH) return `Use at most ${MAX_SUBTYPES_LENGTH} characters for the subtypes.`;
	return null;
}
