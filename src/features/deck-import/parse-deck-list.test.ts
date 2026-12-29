import { describe, expect, it } from 'vitest';
import { parseDeckList, replaceCardName } from './parse-deck-list';

const MOXFIELD_EXPORT = [
	'1 Kefka, Court Mage',
	'   ',
	'1 Anger',
	'1 An Offer You Can\'t Refuse',
	'1 Kroxa, Titan of Death\'s Hunger',
	'1 Otawara, Soaring City',
	'2 Island',
	'2 Mountain',
	'2 Swamp',
	'   ',
	'',
].join('\n');

describe('parseDeckList', () => {
	it('detects the commander in the first block of a Moxfield export', () => {
		const { entries, errors } = parseDeckList(MOXFIELD_EXPORT);

		expect(errors).toEqual([]);
		expect(entries[0]).toEqual({ name: 'Kefka, Court Mage', quantity: 1, section: 'commander' });
		expect(entries.slice(1).every((entry) => entry.section === 'main')).toBe(true);
		expect(entries.map((entry) => entry.name)).toContain("An Offer You Can't Refuse");
		expect(entries.find((entry) => entry.name === 'Island')).toEqual({ name: 'Island', quantity: 2, section: 'main' });
		expect(entries).toHaveLength(8);
	});

	it('detects two partner commanders', () => {
		const { entries } = parseDeckList('1 Thrasios, Triton Hero\n1 Tymna the Weaver\n\n1 Sol Ring\n1 Island');

		expect(entries.filter((entry) => entry.section === 'commander').map((entry) => entry.name)).toEqual([
			'Thrasios, Triton Hero',
			'Tymna the Weaver',
		]);
	});

	it('treats everything as main when there is a single block', () => {
		const { entries } = parseDeckList('1 Sol Ring\n4 Lightning Bolt');

		expect(entries.map((entry) => entry.section)).toEqual(['main', 'main']);
	});

	it('treats everything as main when the first block has more than two cards', () => {
		const { entries } = parseDeckList('1 A\n1 B\n1 C\n\n1 D');

		expect(entries.every((entry) => entry.section === 'main')).toBe(true);
	});

	it('accepts "1 Name", "1x Name", "1 x Name" and a bare name', () => {
		const { entries } = parseDeckList('3 Lightning Bolt\n4x Counterspell\n2 x Brainstorm\nSol Ring');

		expect(entries).toEqual([
			{ name: 'Lightning Bolt', quantity: 3, section: 'main' },
			{ name: 'Counterspell', quantity: 4, section: 'main' },
			{ name: 'Brainstorm', quantity: 2, section: 'main' },
			{ name: 'Sol Ring', quantity: 1, section: 'main' },
		]);
	});

	it('does not read a name starting with X as the "x" quantity marker', () => {
		const { entries } = parseDeckList("1 Xander's Lounge");

		expect(entries[0].name).toBe("Xander's Lounge");
	});

	it('strips set, collector number and foil suffixes and keeps them as a hint', () => {
		const { entries } = parseDeckList(
			'1 Sol Ring (C21) 263\n1 Arcane Signet (CMM) 1001 *F*\n1 Counterspell [MH2]\n1 Brainstorm (ICE)',
		);

		expect(entries).toEqual([
			{ name: 'Sol Ring', quantity: 1, section: 'main', setHint: { set: 'c21', collectorNumber: '263' } },
			{ name: 'Arcane Signet', quantity: 1, section: 'main', setHint: { set: 'cmm', collectorNumber: '1001' } },
			{ name: 'Counterspell', quantity: 1, section: 'main', setHint: { set: 'mh2' } },
			{ name: 'Brainstorm', quantity: 1, section: 'main', setHint: { set: 'ice' } },
		]);
	});

	it('keeps only the front face of a double-faced name', () => {
		const { entries } = parseDeckList('1 Delver of Secrets // Insectile Aberration');

		expect(entries[0].name).toBe('Delver of Secrets');
	});

	it('trims and collapses internal whitespace in names', () => {
		const { entries } = parseDeckList('  2   Sheoldred,   the  Apocalypse   ');

		expect(entries[0]).toEqual({ name: 'Sheoldred, the Apocalypse', quantity: 2, section: 'main' });
	});

	it('merges duplicate names within a section case-insensitively', () => {
		const { entries } = parseDeckList('2 Island\n1 island\n3 ISLAND');

		expect(entries).toEqual([{ name: 'Island', quantity: 6, section: 'main' }]);
	});

	it('keeps the same card apart in different sections', () => {
		const { entries } = parseDeckList('Deck\n1 Island\nSideboard\n1 Island');

		expect(entries.map((entry) => entry.section)).toEqual(['main', 'sideboard']);
	});

	it('reads section headers case-insensitively with an optional colon or count', () => {
		const { entries } = parseDeckList(
			'COMMANDER:\n1 Kefka, Court Mage\nMainboard\n1 Anger\nsideboard:\n1 Pyroblast\nCompanion\n1 Lurrus of the Dream-Den\nMain (2)\n1 Sol Ring\nDeck\n1 Island',
		);

		expect(entries).toEqual([
			{ name: 'Kefka, Court Mage', quantity: 1, section: 'commander' },
			{ name: 'Anger', quantity: 1, section: 'main' },
			{ name: 'Pyroblast', quantity: 1, section: 'sideboard' },
			{ name: 'Lurrus of the Dream-Den', quantity: 1, section: 'sideboard' },
			{ name: 'Sol Ring', quantity: 1, section: 'main' },
			{ name: 'Island', quantity: 1, section: 'main' },
		]);
	});

	it('does not guess a commander when the list has headers', () => {
		const { entries } = parseDeckList('Deck\n1 Sol Ring\n\n1 Island\n1 Swamp');

		expect(entries.every((entry) => entry.section === 'main')).toBe(true);
	});

	it('skips maybeboard cards and reports them', () => {
		const { entries, skipped } = parseDeckList('1 Sol Ring\nMaybeboard\n1 Mana Crypt\nSideboard\n1 Pyroblast');

		expect(entries.map((entry) => entry.name)).toEqual(['Sol Ring', 'Pyroblast']);
		expect(skipped).toEqual([{ name: 'Mana Crypt', quantity: 1, section: 'maybeboard' }]);
	});

	it('ignores comment lines', () => {
		const { entries, errors } = parseDeckList('// Lands\n# ramp\n1 Sol Ring');

		expect(errors).toEqual([]);
		expect(entries).toEqual([{ name: 'Sol Ring', quantity: 1, section: 'main' }]);
	});

	it('does not let comments split the commander block', () => {
		const { entries } = parseDeckList('// Commander\n1 Kefka, Court Mage\n\n// Creatures\n1 Anger\n1 Island');

		expect(entries[0].section).toBe('commander');
	});

	it('reports invalid quantities and missing names with their line number', () => {
		const { entries, errors } = parseDeckList('0 Sol Ring\n1 Island\n251 Swamp\n3x\n4');

		expect(entries).toEqual([{ name: 'Island', quantity: 1, section: 'main' }]);
		expect(errors).toEqual([
			{ line: 1, text: '0 Sol Ring', reason: 'Quantity must be at least 1' },
			{ line: 3, text: '251 Swamp', reason: 'Quantity must be at most 250' },
			{ line: 4, text: '3x', reason: 'Missing card name' },
			{ line: 5, text: '4', reason: 'Missing card name' },
		]);
	});

	it('returns nothing for empty input', () => {
		expect(parseDeckList('  \n\n ')).toEqual({ entries: [], errors: [], skipped: [] });
	});

	it('handles Windows line endings', () => {
		const { entries } = parseDeckList('1 Kefka, Court Mage\r\n\r\n1 Anger\r\n1 Island\r\n');

		expect(entries.map((entry) => entry.section)).toEqual(['commander', 'main', 'main']);
	});
});

describe('replaceCardName', () => {
	it('replaces the name on matching lines and keeps quantity and set suffix', () => {
		const text = '1 Kefka, Court Mage\n\n2 Lightnig Bolt (M10) 146\n1 lightnig bolt\n1 Lightnig Bolt Storm';

		expect(replaceCardName(text, 'Lightnig Bolt', 'Lightning Bolt')).toBe(
			'1 Kefka, Court Mage\n\n2 Lightning Bolt (M10) 146\n1 Lightning Bolt\n1 Lightnig Bolt Storm',
		);
	});
});
