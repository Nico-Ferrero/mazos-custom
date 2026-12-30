import { describe, expect, it } from 'vitest';
import { getCustomizationSupport, getFrameTemplate, scaleBox, templateScale } from './frame-templates';

describe('getFrameTemplate', () => {
	it('has a calibrated template for the 2015 frame with the normal layout', () => {
		const template = getFrameTemplate('2015', 'normal');

		expect(template).toBeDefined();
		expect(template?.artBox).toEqual({ x: 58, y: 118, w: 627, h: 459 });
		expect(template?.width).toBe(745);
		expect(template?.height).toBe(1040);
	});

	it('knows where the type line sits in the 2015 frame', () => {
		const template = getFrameTemplate('2015', 'normal');

		expect(template?.typeBar).toEqual({ x: 54, y: 592, w: 640, h: 46 });
		expect(template?.typeLine).toMatchObject({ left: 64, baseline: 624, capHeight: 24 });
	});

	it('has no template for frames or layouts that are not calibrated', () => {
		expect(getFrameTemplate('2003', 'normal')).toBeUndefined();
		expect(getFrameTemplate('1997', 'normal')).toBeUndefined();
		expect(getFrameTemplate('2015', 'transform')).toBeUndefined();
	});
});

describe('getCustomizationSupport', () => {
	it('supports a normal 2015 card', () => {
		const support = getCustomizationSupport({ frame: '2015', layout: 'normal' });

		expect(support.supported).toBe(true);
	});

	it.each(['transform', 'modal_dfc', 'split', 'adventure', 'saga', 'flip', 'planar'])(
		'explains that the %s layout is not supported yet',
		(layout) => {
			const support = getCustomizationSupport({ frame: '2015', layout });

			expect(support).toEqual({ supported: false, reason: expect.stringMatching(/not supported yet/) });
		},
	);

	it('explains that older frames are not supported yet', () => {
		const support = getCustomizationSupport({ frame: '1997', layout: 'normal' });

		expect(support).toEqual({ supported: false, reason: expect.stringMatching(/1997 frame .*not supported yet/) });
	});

	it('treats planeswalkers as unsupported even with the normal layout', () => {
		const support = getCustomizationSupport({ frame: '2015', layout: 'normal', type_line: 'Legendary Planeswalker — Jace' });

		expect(support.supported).toBe(false);
	});
});

describe('template scaling', () => {
	it('scales template coordinates by the real image height', () => {
		const template = getFrameTemplate('2015', 'normal')!;

		expect(templateScale(template, 1040)).toBe(1);
		expect(templateScale(template, 520)).toBe(0.5);
		expect(scaleBox({ x: 10, y: 20, w: 30, h: 40 }, 0.5)).toEqual({ x: 5, y: 10, w: 15, h: 20 });
	});
});
