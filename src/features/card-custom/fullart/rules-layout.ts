// Lays out a card's rules (and flavor) text for the Full art style: paragraphs, inline mana and
// tap symbols, italic reminder text, loyalty costs, word wrapping and shrink-to-fit. Pure: text
// widths come from the injected `measure`, so it is tested without a canvas.

export interface TextStyle {
	size: number;
	italic: boolean;
}

// Width of `text` set at `style` (e.g. CanvasRenderingContext2D.measureText().width).
export type Measure = (text: string, style: TextStyle) => number;

// All metrics are in ems of the current font size.
export const LINE_HEIGHT = 1.2;
// Where the baseline sits inside a line box.
export const BASELINE = 0.9;
export const PARAGRAPH_GAP = 0.4;
// Room between the rules and the flavor text; the separator rule sits in the middle.
export const FLAVOR_GAP = 0.9;
// Horizontal room a symbol takes; it is drawn a bit smaller, centered in it.
export const SYMBOL_ADVANCE = 0.92;
// Space kept at the start of a loyalty ability for its cost badge.
export const LOYALTY_INDENT = 2.6;
const DEFAULT_STEP = 0.5;
// Flavor text may shrink the rules by this many px before it is dropped instead.
const DEFAULT_FLAVOR_ALLOWANCE = 2;
const EPSILON = 1e-6;

export type Atom =
	| { kind: 'text'; text: string; italic: boolean }
	| { kind: 'symbol'; code: string; italic: boolean }
	| { kind: 'space'; italic: boolean };

export type LineRun =
	| { kind: 'text'; text: string; italic: boolean; x: number; width: number }
	| { kind: 'symbol'; code: string; italic: boolean; x: number; width: number }
	| { kind: 'loyalty'; cost: string; x: number; width: number };

export interface LayoutLine {
	runs: LineRun[];
	// y of the baseline from the top of the text block.
	baseline: number;
	// Right edge of the last run.
	width: number;
	flavor: boolean;
}

export interface RulesLayoutInput {
	oracleText: string;
	flavorText?: string;
	width: number;
	maxHeight: number;
	maxSize: number;
	minSize: number;
	step?: number;
	flavorAllowance?: number;
	measure: Measure;
	// Treats "+1:", "−3:", "0:" at the start of a paragraph as loyalty costs.
	planeswalker?: boolean;
}

export interface RulesLayout {
	size: number;
	lines: LayoutLine[];
	height: number;
	flavorShown: boolean;
	// y of the separator between rules and flavor, when both are shown.
	flavorRule?: number;
	overflow: boolean;
	warnings: string[];
}

const SYMBOL_PATTERN = /\{([^{}]+)\}/g;
const LOYALTY_PATTERN = /^([+−-]?(?:\d+|X)):\s*/;

// Splits one paragraph into words, spaces and symbols. Text inside parentheses (reminder text)
// is italic, the parentheses themselves included.
export function tokenizeParagraph(text: string, baseItalic = false): Atom[] {
	const atoms: Atom[] = [];
	let depth = 0;
	let word = '';
	let wordItalic = false;
	const italicNow = () => baseItalic || depth > 0;
	const flush = () => {
		if (word) atoms.push({ kind: 'text', text: word, italic: wordItalic });
		word = '';
	};
	const pushChar = (char: string, italic: boolean) => {
		if (word && italic !== wordItalic) flush();
		if (!word) wordItalic = italic;
		word += char;
	};

	let cursor = 0;
	const pieces: Array<{ text: string } | { code: string }> = [];
	for (const match of text.matchAll(SYMBOL_PATTERN)) {
		if (match.index > cursor) pieces.push({ text: text.slice(cursor, match.index) });
		pieces.push({ code: match[1].replaceAll('/', '') });
		cursor = match.index + match[0].length;
	}
	if (cursor < text.length) pieces.push({ text: text.slice(cursor) });

	for (const piece of pieces) {
		if ('code' in piece) {
			flush();
			atoms.push({ kind: 'symbol', code: piece.code, italic: italicNow() });
			continue;
		}
		for (const char of piece.text) {
			if (/\s/.test(char)) {
				flush();
				const previous = atoms.at(-1);
				if (previous && previous.kind !== 'space') atoms.push({ kind: 'space', italic: italicNow() });
				continue;
			}
			if (char === '(') depth += 1;
			pushChar(char, italicNow());
			if (char === ')') depth = Math.max(0, depth - 1);
		}
	}
	flush();
	if (atoms.at(-1)?.kind === 'space') atoms.pop();
	return atoms;
}

// Every distinct symbol code in the given texts ({W/P} -> 'WP'), in order of appearance.
export function collectSymbolCodes(...texts: Array<string | undefined>): string[] {
	const codes = new Set<string>();
	for (const text of texts) {
		for (const match of (text ?? '').matchAll(SYMBOL_PATTERN)) codes.add(match[1].replaceAll('/', ''));
	}
	return [...codes];
}

interface Paragraph {
	atoms: Atom[];
	loyalty?: string;
	flavor: boolean;
}

function paragraphsOf(text: string, { flavor, planeswalker }: { flavor: boolean; planeswalker: boolean }): Paragraph[] {
	return text
		.split('\n')
		.map((line) => line.trim())
		.filter(Boolean)
		.map((line) => {
			const loyalty = planeswalker && !flavor ? LOYALTY_PATTERN.exec(line) : null;
			const body = loyalty ? line.slice(loyalty[0].length) : line;
			return { atoms: tokenizeParagraph(body, flavor), loyalty: loyalty?.[1], flavor };
		});
}

type Word = Atom[];

// Words are runs of atoms with no space between them ("{T}:" never breaks).
function wordsOf(atoms: Atom[]): Array<{ word: Word; spaceBefore?: Atom }> {
	const words: Array<{ word: Word; spaceBefore?: Atom }> = [];
	let pendingSpace: Atom | undefined;
	let current: Word | null = null;
	for (const atom of atoms) {
		if (atom.kind === 'space') {
			pendingSpace = atom;
			current = null;
			continue;
		}
		if (!current) {
			current = [];
			words.push({ word: current, spaceBefore: words.length > 0 ? pendingSpace : undefined });
			pendingSpace = undefined;
		}
		current.push(atom);
	}
	return words;
}

interface Laid {
	lines: LayoutLine[];
	height: number;
	flavorRule?: number;
	tooWide: boolean;
}

function layoutAt(paragraphs: Paragraph[], size: number, width: number, measure: Measure): Laid {
	const lineHeight = size * LINE_HEIGHT;
	const lines: LayoutLine[] = [];
	let y = 0;
	let tooWide = false;
	let flavorRule: number | undefined;
	let previous: Paragraph | undefined;

	const atomWidth = (atom: Atom) => {
		if (atom.kind === 'symbol') return size * SYMBOL_ADVANCE;
		return measure(atom.kind === 'space' ? ' ' : atom.text, { size, italic: atom.italic });
	};

	for (const paragraph of paragraphs) {
		if (previous) {
			if (paragraph.flavor && !previous.flavor) {
				flavorRule = y + (size * FLAVOR_GAP) / 2;
				y += size * FLAVOR_GAP;
			} else if (!paragraph.flavor) {
				y += size * PARAGRAPH_GAP;
			}
		}
		previous = paragraph;

		const indent = paragraph.loyalty !== undefined ? size * LOYALTY_INDENT : 0;
		let runs: LineRun[] = paragraph.loyalty !== undefined ? [{ kind: 'loyalty', cost: paragraph.loyalty, x: 0, width: indent }] : [];
		let x = indent;
		let lineHasWord = false;

		const pushLine = () => {
			lines.push({ runs, baseline: y + size * BASELINE, width: x, flavor: paragraph.flavor });
			if (x > width + EPSILON) tooWide = true;
			y += lineHeight;
			runs = [];
			x = indent;
			lineHasWord = false;
		};

		const append = (atom: Atom, atomW: number) => {
			const last = runs.at(-1);
			if (atom.kind !== 'symbol') {
				const text = atom.kind === 'space' ? ' ' : atom.text;
				if (last?.kind === 'text' && last.italic === atom.italic) {
					last.text += text;
					last.width += atomW;
				} else {
					runs.push({ kind: 'text', text, italic: atom.italic, x, width: atomW });
				}
			} else {
				runs.push({ kind: 'symbol', code: atom.code, italic: atom.italic, x, width: atomW });
			}
			x += atomW;
		};

		for (const { word, spaceBefore } of wordsOf(paragraph.atoms)) {
			const wordWidth = word.reduce((sum, atom) => sum + atomWidth(atom), 0);
			const spaceWidth = spaceBefore && lineHasWord ? atomWidth(spaceBefore) : 0;
			if (lineHasWord && x + spaceWidth + wordWidth > width + EPSILON) pushLine();
			if (spaceBefore && lineHasWord) append(spaceBefore, spaceWidth);
			for (const atom of word) append(atom, atomWidth(atom));
			lineHasWord = true;
		}
		if (lineHasWord || runs.length > 0) pushLine();
	}
	return { lines, height: y, flavorRule, tooWide };
}

function candidateSizes(maxSize: number, minSize: number, step: number): number[] {
	const sizes: number[] = [];
	for (let size = maxSize; size > minSize + EPSILON; size -= step) sizes.push(Math.round(size * 1000) / 1000);
	sizes.push(minSize);
	return sizes;
}

export function layoutRulesText(input: RulesLayoutInput): RulesLayout {
	const { width, maxHeight, maxSize, minSize, measure } = input;
	const planeswalker = Boolean(input.planeswalker);
	const rules = paragraphsOf(input.oracleText, { flavor: false, planeswalker });
	const flavor = paragraphsOf(input.flavorText ?? '', { flavor: true, planeswalker });
	const sizes = candidateSizes(maxSize, minSize, input.step ?? DEFAULT_STEP);
	const fits = (laid: Laid) => !laid.tooWide && laid.height <= maxHeight + EPSILON;

	const result = (size: number, laid: Laid, flavorShown: boolean, overflow: boolean): RulesLayout => ({
		size,
		lines: laid.lines,
		height: laid.height,
		flavorShown,
		flavorRule: laid.flavorRule,
		overflow,
		warnings: overflow ? ['The rules text is too long to fit the card, so the end is cut off.'] : [],
	});

	let rulesSize: number | undefined;
	let rulesLaid: Laid | undefined;
	for (const size of sizes) {
		const laid = layoutAt(rules, size, width, measure);
		if (fits(laid)) {
			rulesSize = size;
			rulesLaid = laid;
			break;
		}
	}
	if (rulesSize === undefined || !rulesLaid) {
		return result(minSize, layoutAt(rules, minSize, width, measure), false, true);
	}

	if (flavor.length > 0) {
		const lowest = rules.length > 0 ? rulesSize - (input.flavorAllowance ?? DEFAULT_FLAVOR_ALLOWANCE) : minSize;
		for (const size of sizes) {
			if (size > rulesSize + EPSILON) continue;
			if (size < lowest - EPSILON || size < minSize - EPSILON) break;
			const laid = layoutAt([...rules, ...flavor], size, width, measure);
			if (fits(laid)) return result(size, laid, true, false);
		}
	}
	return result(rulesSize, rulesLaid, false, false);
}
