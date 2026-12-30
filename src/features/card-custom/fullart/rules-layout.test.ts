import { describe, expect, it } from 'vitest';
import {
	FLAVOR_GAP,
	LINE_HEIGHT,
	LOYALTY_INDENT,
	PARAGRAPH_GAP,
	SYMBOL_ADVANCE,
	collectSymbolCodes,
	layoutRulesText,
	tokenizeParagraph,
	type LayoutLine,
	type Measure,
	type RulesLayoutInput,
} from './rules-layout';

// Every character is half the font size wide; italics are a touch narrower.
const measure: Measure = (text, style) => text.length * style.size * (style.italic ? 0.45 : 0.5);

function layout(overrides: Partial<RulesLayoutInput>) {
	return layoutRulesText({
		oracleText: '',
		width: 300,
		maxHeight: 1000,
		maxSize: 20,
		minSize: 10,
		measure,
		...overrides,
	});
}

function lineText(line: LayoutLine): string {
	return line.runs
		.map((run) => (run.kind === 'text' ? run.text : run.kind === 'symbol' ? `{${run.code}}` : `[${run.cost}]`))
		.join('');
}

describe('tokenizeParagraph', () => {
	it('separates words, spaces and braced symbols', () => {
		expect(tokenizeParagraph('{T}: Add {C}{C}.')).toEqual([
			{ kind: 'symbol', code: 'T', italic: false },
			{ kind: 'text', text: ':', italic: false },
			{ kind: 'space', italic: false },
			{ kind: 'text', text: 'Add', italic: false },
			{ kind: 'space', italic: false },
			{ kind: 'symbol', code: 'C', italic: false },
			{ kind: 'symbol', code: 'C', italic: false },
			{ kind: 'text', text: '.', italic: false },
		]);
	});

	it('names hybrid, Phyrexian and numeric symbols like Scryfall’s symbol files', () => {
		const codes = tokenizeParagraph('{W/U}{B/P}{2/G}{10}{X}').map((atom) => (atom.kind === 'symbol' ? atom.code : null));
		expect(codes).toEqual(['WU', 'BP', '2G', '10', 'X']);
	});

	it('sets reminder text in italics, parentheses and symbols included', () => {
		const atoms = tokenizeParagraph('Flash (You may cast {it}.) Go');
		expect(atoms.map((atom) => [atom.kind === 'text' ? atom.text : atom.kind, atom.italic])).toEqual([
			['Flash', false],
			['space', false],
			['(You', true],
			['space', true],
			['may', true],
			['space', true],
			['cast', true],
			['space', true],
			['symbol', true],
			['.)', true],
			['space', false],
			['Go', false],
		]);
	});
});

describe('layoutRulesText: wrapping', () => {
	it('returns nothing for a card without rules or flavor text', () => {
		expect(layout({})).toMatchObject({ lines: [], height: 0, overflow: false, flavorShown: false, size: 20 });
	});

	it('wraps words greedily within the width', () => {
		// 10 px per character at size 20: 30 characters per line.
		const result = layout({ oracleText: 'aaaa bbbb cccc dddd eeee ffff gggg hhhh' });

		expect(result.lines.map(lineText)).toEqual(['aaaa bbbb cccc dddd eeee ffff', 'gggg hhhh']);
		expect(result.lines.every((line) => line.width <= 300)).toBe(true);
	});

	it('starts each paragraph on a new line, with a gap between paragraphs', () => {
		const result = layout({ oracleText: 'Flying\nVigilance' });

		expect(result.lines.map(lineText)).toEqual(['Flying', 'Vigilance']);
		const [first, second] = result.lines;
		expect(second.baseline - first.baseline).toBeCloseTo(20 * (LINE_HEIGHT + PARAGRAPH_GAP));
		expect(result.height).toBeCloseTo(20 * (2 * LINE_HEIGHT + PARAGRAPH_GAP));
	});

	it('lays symbols inline at the text size and never breaks a symbol from its punctuation', () => {
		// "{T}:" is one unbreakable word; 29 characters fill the line before it.
		const result = layout({ oracleText: `${'a'.repeat(28)} {T}: Draw.` });

		expect(result.lines.map(lineText)).toEqual(['a'.repeat(28), '{T}: Draw.']);
		const symbol = result.lines[1].runs[0];
		expect(symbol).toEqual({ kind: 'symbol', code: 'T', x: 0, width: 20 * SYMBOL_ADVANCE, italic: false });
		expect(result.lines[1].runs[1]).toMatchObject({ kind: 'text', text: ': Draw.', x: 20 * SYMBOL_ADVANCE });
	});

	it('keeps reminder text as italic runs', () => {
		const result = layout({ oracleText: 'Ward (Pay.) Go' });

		expect(result.lines[0].runs).toEqual([
			{ kind: 'text', text: 'Ward ', italic: false, x: 0, width: 50 },
			{ kind: 'text', text: '(Pay.)', italic: true, x: 50, width: 54 },
			{ kind: 'text', text: ' Go', italic: false, x: 104, width: 30 },
		]);
	});

	it('flags a word wider than the box as overflowing', () => {
		const result = layout({ oracleText: 'x'.repeat(80), minSize: 20 });

		expect(result.overflow).toBe(true);
	});
});

describe('layoutRulesText: fitting', () => {
	const long = Array.from({ length: 60 }, (_, index) => `word${index}`).join(' ');

	it('uses the largest size whose text fits the height', () => {
		const result = layout({ oracleText: long, maxHeight: 200 });

		expect(result.overflow).toBe(false);
		expect(result.size).toBeLessThan(20);
		expect(result.height).toBeLessThanOrEqual(200);
		const bigger = layout({ oracleText: long, maxHeight: 200, maxSize: result.size + 0.5, minSize: result.size + 0.5 });
		expect(bigger.height).toBeGreaterThan(200);
	});

	it('reports a warning when the text does not fit even at the smallest size', () => {
		const result = layout({ oracleText: long, maxHeight: 40 });

		expect(result.size).toBe(10);
		expect(result.overflow).toBe(true);
		expect(result.warnings).toEqual([expect.stringMatching(/rules text/i)]);
	});

	it('shows flavor text under a separator when there is room', () => {
		const result = layout({ oracleText: 'Flying', flavorText: 'The sky.\n—Someone' });

		expect(result.flavorShown).toBe(true);
		expect(result.lines.map((line) => [lineText(line), line.flavor])).toEqual([
			['Flying', false],
			['The sky.', true],
			['—Someone', true],
		]);
		expect(result.lines.slice(1).every((line) => line.runs.every((run) => run.kind !== 'text' || run.italic))).toBe(true);
		const ruleY = result.flavorRule!;
		expect(ruleY).toBeGreaterThan(result.lines[0].baseline);
		expect(ruleY).toBeLessThan(result.lines[1].baseline - 20 * 0.7);
		expect(result.height).toBeCloseTo(20 * (3 * LINE_HEIGHT + FLAVOR_GAP));
	});

	it('drops the flavor text before shrinking the rules', () => {
		// Two lines of rules fit at full size; flavor would need two more.
		const result = layout({ oracleText: 'Flying\nVigilance', flavorText: 'A\nB', maxHeight: 20 * (2 * LINE_HEIGHT + PARAGRAPH_GAP) });

		expect(result.size).toBe(20);
		expect(result.flavorShown).toBe(false);
		expect(result.lines.some((line) => line.flavor)).toBe(false);
		expect(result.warnings).toEqual([]);
	});

	it('shows only the flavor text when there are no rules', () => {
		const result = layout({ flavorText: 'Quiet.' });

		expect(result.flavorShown).toBe(true);
		expect(result.flavorRule).toBeUndefined();
		expect(result.lines.map(lineText)).toEqual(['Quiet.']);
	});
});

describe('layoutRulesText: loyalty abilities', () => {
	it('draws the cost as a badge and hangs the ability text after it', () => {
		const text = `+1: Draw a card. At the beginning of the next end step, untap up to two lands.\n−3: Put target nonland permanent into its owner's library.`;
		const result = layout({ oracleText: text, planeswalker: true });

		const first = result.lines[0];
		expect(first.runs[0]).toEqual({ kind: 'loyalty', cost: '+1', x: 0, width: 20 * LOYALTY_INDENT });
		expect(first.runs[1]).toMatchObject({ kind: 'text', x: 20 * LOYALTY_INDENT });
		const continuation = result.lines[1];
		expect(continuation.runs[0].x).toBe(20 * LOYALTY_INDENT);
		const minus = result.lines.find((line) => line.runs[0].kind === 'loyalty' && line !== first);
		expect(minus?.runs[0]).toMatchObject({ cost: '−3' });
		expect(result.lines.every((line) => line.width <= 300)).toBe(true);
	});

	it('leaves static abilities of a planeswalker unindented, and ignores costs on other cards', () => {
		const walker = layout({ oracleText: 'Static text.\n0: Nothing.', planeswalker: true });
		expect(walker.lines[0].runs[0]).toMatchObject({ kind: 'text', x: 0 });
		expect(walker.lines[1].runs[0]).toMatchObject({ kind: 'loyalty', cost: '0' });

		const creature = layout({ oracleText: '+1: Not a cost here.' });
		expect(creature.lines[0].runs[0]).toMatchObject({ kind: 'text', text: '+1: Not a cost here.' });
	});
});

describe('collectSymbolCodes', () => {
	it('lists every symbol once, across texts', () => {
		expect(collectSymbolCodes('{2}{B}{B}', '{T}: Add {B}. ({W/P} can be paid with 2 life.)', undefined)).toEqual([
			'2',
			'B',
			'T',
			'WP',
		]);
	});
});
