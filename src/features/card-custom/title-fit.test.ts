import { describe, expect, it } from 'vitest';
import { countManaSymbols, fitTitleText, getNameLayout } from './title-fit';
import { getFrameTemplate } from './frame-templates';

describe('countManaSymbols', () => {
	it('counts every braced symbol', () => {
		expect(countManaSymbols('{2}{U}{U}')).toBe(3);
		expect(countManaSymbols('{W/U}{W/U}{X}')).toBe(3);
		expect(countManaSymbols('{1}')).toBe(1);
	});

	it('is zero for lands and missing costs', () => {
		expect(countManaSymbols('')).toBe(0);
		expect(countManaSymbols(undefined)).toBe(0);
	});
});

describe('fitTitleText', () => {
	// A fake font where every character is 0.5em wide.
	const measureFor = (text: string) => (size: number) => text.length * size * 0.5;

	it('keeps the base size when the text fits', () => {
		const fit = fitTitleText({ maxWidth: 300, baseSize: 40, minSize: 30, minScaleX: 0.8, measure: measureFor('Sol Ring') });

		expect(fit).toEqual({ size: 40, scaleX: 1, width: 160 });
	});

	it('shrinks the font until the text fits', () => {
		// 20 chars: 400 px at 40 px; fits 300 px at 30 px.
		const fit = fitTitleText({ maxWidth: 300, baseSize: 40, minSize: 28, minScaleX: 0.8, measure: measureFor('x'.repeat(20)) });

		expect(fit.scaleX).toBe(1);
		expect(fit.size).toBeLessThanOrEqual(30);
		expect(fit.size).toBeGreaterThan(29);
		expect(fit.width).toBeLessThanOrEqual(300);
	});

	it('condenses horizontally once the minimum size is reached', () => {
		// 30 chars at the 30 px minimum: 450 px, condensed to 400 / 450 to fit.
		const fit = fitTitleText({ maxWidth: 400, baseSize: 40, minSize: 30, minScaleX: 0.8, measure: measureFor('x'.repeat(30)) });

		expect(fit.size).toBe(30);
		expect(fit.scaleX).toBeCloseTo(400 / 450);
		expect(fit.width).toBeCloseTo(400);
	});

	it('stops at the minimum condense even if the text still overflows', () => {
		const fit = fitTitleText({ maxWidth: 100, baseSize: 40, minSize: 30, minScaleX: 0.8, measure: measureFor('x'.repeat(30)) });

		expect(fit).toEqual({ size: 30, scaleX: 0.8, width: 360 });
	});
});

describe('getNameLayout', () => {
	const template = getFrameTemplate('2015', 'normal')!;

	it('ends the name area before the mana cost', () => {
		const one = getNameLayout(template, 1);
		const three = getNameLayout(template, 3);

		expect(one.left).toBe(template.nameBox.x);
		expect(one.baseline).toBe(template.title.baseline);
		expect(one.manaLeft).toBeCloseTo(template.title.manaRight - template.title.manaSymbolAdvance);
		expect(three.maxWidth).toBeCloseTo(one.maxWidth - 2 * template.title.manaSymbolAdvance);
	});

	it('uses the whole bar when there is no mana cost', () => {
		const layout = getNameLayout(template, 0);

		expect(layout.manaLeft).toBe(template.nameBox.x + template.nameBox.w);
		expect(layout.maxWidth).toBe(template.nameBox.w - template.title.manaGap);
	});
});
