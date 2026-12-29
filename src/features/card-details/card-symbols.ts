export type SymbolSegment =
	| { type: 'text'; value: string }
	| { type: 'symbol'; symbol: string; code: string };

const SYMBOL_PATTERN = /\{([^{}]+)\}/g;
const SYMBOL_BASE_URL = 'https://svgs.scryfall.io/card-symbols';

// Splits mana costs and rules text ("{T}: Add {G}.") into text and symbol segments.
// Scryfall names symbol files after the symbol without slashes: {W/U} -> WU.svg.
export function parseSymbolText(text: string): SymbolSegment[] {
	const segments: SymbolSegment[] = [];
	let cursor = 0;

	for (const match of text.matchAll(SYMBOL_PATTERN)) {
		if (match.index > cursor) segments.push({ type: 'text', value: text.slice(cursor, match.index) });
		segments.push({ type: 'symbol', symbol: match[0], code: match[1].replaceAll('/', '') });
		cursor = match.index + match[0].length;
	}

	if (cursor < text.length) segments.push({ type: 'text', value: text.slice(cursor) });
	return segments;
}

export function getSymbolUrl(code: string): string {
	return `${SYMBOL_BASE_URL}/${encodeURIComponent(code)}.svg`;
}
