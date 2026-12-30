import { describe, expect, it } from 'vitest';
import { buildTypeLine, getCustomTypeLine, MAX_SUBTYPES_LENGTH, normalizeSubtypes, splitTypeLine, validateSubtypes } from './type-line';

describe('splitTypeLine', () => {
	it.each([
		['Legendary Creature — Phyrexian Praetor', 'Legendary Creature', 'Phyrexian Praetor'],
		['Instant', 'Instant', ''],
		['Artifact Creature — Golem', 'Artifact Creature', 'Golem'],
		['Legendary Enchantment Creature — God', 'Legendary Enchantment Creature', 'God'],
		['Basic Land — Island', 'Basic Land', 'Island'],
	])('splits "%s" into its base type and subtypes', (typeLine, base, subtypes) => {
		expect(splitTypeLine(typeLine)).toEqual({ base, subtypes });
	});

	it('treats a missing type line as empty', () => {
		expect(splitTypeLine(undefined)).toEqual({ base: '', subtypes: '' });
	});
});

describe('buildTypeLine', () => {
	it('joins the base and the subtypes with an em dash', () => {
		expect(buildTypeLine('Legendary Creature', 'Phyrexian Overlord')).toBe('Legendary Creature — Phyrexian Overlord');
	});

	it('adds subtypes to a card that had none', () => {
		expect(buildTypeLine('Instant', 'Jedi')).toBe('Instant — Jedi');
	});

	it('keeps only the base when the subtypes are cleared', () => {
		expect(buildTypeLine('Basic Land', '')).toBe('Basic Land');
		expect(buildTypeLine('Basic Land', '   ')).toBe('Basic Land');
	});
});

describe('getCustomTypeLine', () => {
	it('is the original type line while the subtypes are not customized', () => {
		expect(getCustomTypeLine('Artifact', undefined)).toBe('Artifact');
	});

	it('replaces only the subtypes', () => {
		expect(getCustomTypeLine('Legendary Creature — Phyrexian Praetor', 'Phyrexian Overlord')).toBe(
			'Legendary Creature — Phyrexian Overlord',
		);
		expect(getCustomTypeLine('Legendary Creature — Phyrexian Praetor', '')).toBe('Legendary Creature');
	});
});

describe('normalizeSubtypes', () => {
	it('trims and collapses spaces', () => {
		expect(normalizeSubtypes('  Phyrexian    Overlord ')).toBe('Phyrexian Overlord');
		expect(normalizeSubtypes('\tJedi\n')).toBe('Jedi');
	});
});

describe('validateSubtypes', () => {
	it('accepts ordinary subtypes and an empty value', () => {
		expect(validateSubtypes('Phyrexian Overlord')).toBeNull();
		expect(validateSubtypes('')).toBeNull();
	});

	it(`rejects subtypes longer than ${MAX_SUBTYPES_LENGTH} characters`, () => {
		expect(validateSubtypes('x'.repeat(MAX_SUBTYPES_LENGTH))).toBeNull();
		expect(validateSubtypes('x'.repeat(MAX_SUBTYPES_LENGTH + 1))).toMatch(/40 characters/);
	});

	it('rejects an em dash, which would change the card type', () => {
		expect(validateSubtypes('Elf — Druid')).toMatch(/dash/);
	});

	it('validates the normalized value', () => {
		expect(validateSubtypes(`  ${'x'.repeat(MAX_SUBTYPES_LENGTH)}  `)).toBeNull();
	});
});
