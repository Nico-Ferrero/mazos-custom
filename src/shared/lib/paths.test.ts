import { describe, expect, it } from 'vitest';
import { stripBase, withBase } from './paths';

describe('withBase', () => {
	describe('with the root base', () => {
		it('leaves absolute paths unchanged', () => {
			expect(withBase('/search', '/')).toBe('/search');
			expect(withBase('/deck/import', '/')).toBe('/deck/import');
		});

		it('maps the root to the root', () => {
			expect(withBase('/', '/')).toBe('/');
			expect(withBase('', '/')).toBe('/');
		});

		it('adds a missing leading slash', () => {
			expect(withBase('search', '/')).toBe('/search');
		});
	});

	describe('with a project base', () => {
		for (const base of ['/mazos-custom/', '/mazos-custom', 'mazos-custom/', 'mazos-custom']) {
			it(`prefixes paths with "${base}" without doubling slashes`, () => {
				expect(withBase('/search', base)).toBe('/mazos-custom/search');
				expect(withBase('search', base)).toBe('/mazos-custom/search');
				expect(withBase('/deck/import', base)).toBe('/mazos-custom/deck/import');
			});

			it(`maps the root to the base root for "${base}"`, () => {
				expect(withBase('/', base)).toBe('/mazos-custom/');
				expect(withBase('', base)).toBe('/mazos-custom/');
			});
		}

		it('keeps query strings and hashes', () => {
			expect(withBase('/card?id=abc', '/mazos-custom/')).toBe('/mazos-custom/card?id=abc');
			expect(withBase('/search?q=elf#results', '/mazos-custom/')).toBe('/mazos-custom/search?q=elf#results');
			expect(withBase('/?x=1', '/mazos-custom/')).toBe('/mazos-custom/?x=1');
			expect(withBase('/#top', '/mazos-custom/')).toBe('/mazos-custom/#top');
		});

		it('collapses repeated slashes at the join', () => {
			expect(withBase('//search', '/mazos-custom//')).toBe('/mazos-custom/search');
		});
	});

	it('defaults to the configured base', () => {
		expect(withBase('/search')).toBe(withBase('/search', import.meta.env.BASE_URL));
	});
});

describe('stripBase', () => {
	it('returns the pathname unchanged with the root base', () => {
		expect(stripBase('/search', '/')).toBe('/search');
		expect(stripBase('/', '/')).toBe('/');
	});

	for (const base of ['/mazos-custom/', '/mazos-custom']) {
		it(`removes "${base}" from pathnames under it`, () => {
			expect(stripBase('/mazos-custom/search', base)).toBe('/search');
			expect(stripBase('/mazos-custom/deck/import', base)).toBe('/deck/import');
			expect(stripBase('/mazos-custom/search?q=elf', base)).toBe('/search?q=elf');
		});

		it(`maps the base itself to the root for "${base}"`, () => {
			expect(stripBase('/mazos-custom', base)).toBe('/');
			expect(stripBase('/mazos-custom/', base)).toBe('/');
			expect(stripBase('/mazos-custom?x=1', base)).toBe('/?x=1');
		});

		it(`returns null for paths outside "${base}"`, () => {
			expect(stripBase('/search', base)).toBeNull();
			expect(stripBase('/mazos-customer/search', base)).toBeNull();
			expect(stripBase('//evil.example/mazos-custom/search', base)).toBeNull();
		});
	}

	it('round-trips withBase', () => {
		expect(stripBase(withBase('/card?id=1', '/mazos-custom/'), '/mazos-custom/')).toBe('/card?id=1');
		expect(stripBase(withBase('/', '/mazos-custom/'), '/mazos-custom/')).toBe('/');
	});
});
