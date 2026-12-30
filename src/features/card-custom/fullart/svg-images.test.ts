import { describe, expect, it } from 'vitest';
import { setIconUrl, sizeSvg } from './svg-images';

describe('sizeSvg', () => {
	it('gives an SVG without a size explicit dimensions from its viewBox', () => {
		const sized = sizeSvg('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 20"><path/></svg>', 100);

		expect(sized).toContain('width="160"');
		expect(sized).toContain('height="100"');
		expect(sized).toContain('viewBox="0 0 32 20"');
	});

	it('replaces an existing size', () => {
		const sized = sizeSvg('<svg width="10px" height="12" viewBox="0 0 10 10"></svg>', 50);

		expect(sized).toMatch(/^<svg width="50" height="50" viewBox="0 0 10 10"><\/svg>$/);
	});

	it('falls back to a square without a viewBox', () => {
		expect(sizeSvg('<svg><g/></svg>', 64)).toBe('<svg width="64" height="64"><g/></svg>');
	});
});

describe('setIconUrl', () => {
	it('points at Scryfall’s set symbol', () => {
		expect(setIconUrl('dmu')).toBe('https://svgs.scryfall.io/sets/dmu.svg');
	});
});
