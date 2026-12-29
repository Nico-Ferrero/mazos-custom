import type { DeckSection } from '@/features/decks/deck.types';

export const MAX_QUANTITY = 250;

// Optional printing given in the list, e.g. "1 Sol Ring (C21) 263". Set codes are lowercased like Scryfall's.
export interface SetHint {
	set: string;
	collectorNumber?: string;
}

export interface ParsedDeckEntry {
	name: string;
	quantity: number;
	section: DeckSection;
	setHint?: SetHint;
}

export interface SkippedDeckEntry {
	name: string;
	quantity: number;
	section: 'maybeboard';
}

export interface DeckListError {
	// 1-based line number in the original text.
	line: number;
	text: string;
	reason: string;
}

export interface ParsedDeckList {
	entries: ParsedDeckEntry[];
	errors: DeckListError[];
	// Maybeboard cards: read but not imported.
	skipped: SkippedDeckEntry[];
}

type ParsedSection = DeckSection | 'maybeboard';

const SECTION_HEADERS: Record<string, ParsedSection> = {
	commander: 'commander',
	deck: 'main',
	main: 'main',
	mainboard: 'main',
	sideboard: 'sideboard',
	companion: 'sideboard',
	maybeboard: 'maybeboard',
};

// "Sideboard", "Sideboard:", "Sideboard (15)".
const HEADER_PATTERN = /^([a-z]+)\s*(?:\(\d+\))?\s*:?$/i;
const QUANTITY_PATTERN = /^(\d+)\s*x?(?:\s+(.*))?$/i;
const FOIL_SUFFIX = /\s+\*[a-z]+\*$/i;
const SET_AND_NUMBER_SUFFIX = /\s+\(([a-z0-9]+)\)\s+(\S+)$/i;
const SET_SUFFIX = /\s+[([]([a-z0-9]+)[)\]]$/i;

function readHeader(line: string): ParsedSection | undefined {
	const match = HEADER_PATTERN.exec(line);
	return match ? SECTION_HEADERS[match[1].toLowerCase()] : undefined;
}

function isComment(line: string): boolean {
	return line.startsWith('//') || line.startsWith('#');
}

function splitName(raw: string): { name: string; setHint?: SetHint } {
	let rest = raw;
	while (FOIL_SUFFIX.test(rest)) rest = rest.replace(FOIL_SUFFIX, '');

	let setHint: SetHint | undefined;
	const withNumber = SET_AND_NUMBER_SUFFIX.exec(rest);
	const setOnly = withNumber ? null : SET_SUFFIX.exec(rest);
	if (withNumber) {
		setHint = { set: withNumber[1].toLowerCase(), collectorNumber: withNumber[2] };
		rest = rest.slice(0, withNumber.index);
	} else if (setOnly) {
		setHint = { set: setOnly[1].toLowerCase() };
		rest = rest.slice(0, setOnly.index);
	}

	const frontFace = rest.split('//')[0];
	const name = frontFace.replace(/\s+/g, ' ').trim();
	return setHint ? { name, setHint } : { name };
}

type CardLine =
	| { ok: true; name: string; quantity: number; setHint?: SetHint }
	| { ok: false; reason: string };

function readCardLine(line: string): CardLine {
	const match = QUANTITY_PATTERN.exec(line);
	const quantity = match ? Number(match[1]) : 1;
	const rawName = match ? (match[2] ?? '') : line;

	if (quantity < 1) return { ok: false, reason: 'Quantity must be at least 1' };
	if (quantity > MAX_QUANTITY) return { ok: false, reason: `Quantity must be at most ${MAX_QUANTITY}` };

	const { name, setHint } = splitName(rawName);
	if (!name) return { ok: false, reason: 'Missing card name' };
	return setHint ? { ok: true, name, quantity, setHint } : { ok: true, name, quantity };
}

interface RawEntry {
	name: string;
	quantity: number;
	section: ParsedSection;
	setHint?: SetHint;
	block: number;
}

// Parses a pasted deck list (Moxfield, Archidekt, Arena or plain "4 Name" lines).
// Never throws: bad lines are returned in `errors`.
export function parseDeckList(text: string): ParsedDeckList {
	const lines = text.split(/\r?\n/);
	const raw: RawEntry[] = [];
	const errors: DeckListError[] = [];
	let section: ParsedSection = 'main';
	let hasHeaders = false;
	let block = 0;
	let blockHasCards = false;

	lines.forEach((original, index) => {
		const line = original.trim();
		if (!line) {
			if (blockHasCards) block += 1;
			blockHasCards = false;
			return;
		}
		if (isComment(line)) return;

		const header = readHeader(line);
		if (header) {
			section = header;
			hasHeaders = true;
			return;
		}

		const card = readCardLine(line);
		if (!card.ok) {
			errors.push({ line: index + 1, text: line, reason: card.reason });
			return;
		}
		raw.push({ name: card.name, quantity: card.quantity, section, setHint: card.setHint, block });
		blockHasCards = true;
	});

	// Without headers, Moxfield-style exports put the commander(s) alone in the first block.
	const firstBlock = raw.filter((entry) => entry.block === 0);
	const hasMoreBlocks = raw.some((entry) => entry.block > 0);
	if (!hasHeaders && hasMoreBlocks && firstBlock.length >= 1 && firstBlock.length <= 2) {
		for (const entry of firstBlock) entry.section = 'commander';
	}

	return { ...mergeEntries(raw), errors };
}

function mergeEntries(raw: RawEntry[]): Pick<ParsedDeckList, 'entries' | 'skipped'> {
	const merged = new Map<string, ParsedDeckEntry | SkippedDeckEntry>();
	for (const { name, quantity, section, setHint } of raw) {
		const key = `${section}:${name.toLowerCase()}`;
		const existing = merged.get(key);
		if (existing) {
			existing.quantity += quantity;
		} else if (section === 'maybeboard') {
			merged.set(key, { name, quantity, section });
		} else {
			merged.set(key, setHint ? { name, quantity, section, setHint } : { name, quantity, section });
		}
	}

	const all = [...merged.values()];
	return {
		entries: all.filter((entry): entry is ParsedDeckEntry => entry.section !== 'maybeboard'),
		skipped: all.filter((entry): entry is SkippedDeckEntry => entry.section === 'maybeboard'),
	};
}

// Swaps a card name in the pasted text, e.g. to apply a "Did you mean" suggestion.
// Only lines whose parsed name is `from` change; quantity and printing suffixes stay as typed.
export function replaceCardName(text: string, from: string, to: string): string {
	const target = from.toLowerCase();
	return text
		.split('\n')
		.map((line) => {
			const trimmed = line.trim();
			if (!trimmed || isComment(trimmed) || readHeader(trimmed)) return line;
			const card = readCardLine(trimmed);
			if (!card.ok || card.name.toLowerCase() !== target) return line;
			const start = line.toLowerCase().indexOf(target);
			return start === -1 ? line : line.slice(0, start) + to + line.slice(start + from.length);
		})
		.join('\n');
}
