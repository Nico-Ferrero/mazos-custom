import { describe, expect, it } from 'vitest';
import { DECK_NAME_MAX_LENGTH, validateDeckName } from './deck-name';

describe('validateDeckName', () => {
	it('accepts a plain name', () => {
		expect(validateDeckName('Kefka')).toEqual({ ok: true, name: 'Kefka' });
	});

	it('trims and collapses internal whitespace', () => {
		expect(validateDeckName('  Kefka \t  Court\n Mage  ')).toEqual({ ok: true, name: 'Kefka Court Mage' });
	});

	it.each(['', '   ', '\n\t'])('rejects an empty name (%j)', (raw) => {
		expect(validateDeckName(raw)).toEqual({ ok: false, error: 'Enter a deck name.' });
	});

	it('accepts a name at the maximum length', () => {
		const name = 'a'.repeat(DECK_NAME_MAX_LENGTH);
		expect(validateDeckName(name)).toEqual({ ok: true, name });
	});

	it('rejects a name over the maximum length', () => {
		expect(validateDeckName('a'.repeat(DECK_NAME_MAX_LENGTH + 1))).toEqual({
			ok: false,
			error: `Use ${DECK_NAME_MAX_LENGTH} characters or fewer.`,
		});
	});

	it('measures length after normalizing whitespace', () => {
		const name = `  ${'a'.repeat(DECK_NAME_MAX_LENGTH)}  `;
		expect(validateDeckName(name)).toEqual({ ok: true, name: 'a'.repeat(DECK_NAME_MAX_LENGTH) });
	});
});
