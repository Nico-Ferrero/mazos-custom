import { describe, expect, it } from 'vitest';
import { clampCrop, coverSourceRect, DEFAULT_CROP, MAX_ZOOM, panCrop } from './crop-geometry';

const box = { w: 600, h: 400 };

describe('clampCrop', () => {
	it('keeps pan offsets in [-1, 1] and zoom in [1, MAX_ZOOM]', () => {
		expect(clampCrop({ x: 3, y: -2, zoom: 0.2 })).toEqual({ x: 1, y: -1, zoom: 1 });
		expect(clampCrop({ x: 0.5, y: 0, zoom: 99 })).toEqual({ x: 0.5, y: 0, zoom: MAX_ZOOM });
	});

	it('falls back to the default for values that are not finite', () => {
		expect(clampCrop({ x: Number.NaN, y: Infinity, zoom: Number.NaN })).toEqual(DEFAULT_CROP);
	});
});

describe('coverSourceRect', () => {
	it('covers the box with a centered crop of a wider image', () => {
		// 1200x400 into 600x400: scale 1, so a 600x400 window centered horizontally.
		expect(coverSourceRect({ width: 1200, height: 400 }, box, DEFAULT_CROP)).toEqual({ sx: 300, sy: 0, sw: 600, sh: 400 });
	});

	it('covers the box with a centered crop of a taller image', () => {
		// 300x600 into 600x400: scale 2, so a 300x200 window centered vertically.
		expect(coverSourceRect({ width: 300, height: 600 }, box, DEFAULT_CROP)).toEqual({ sx: 0, sy: 200, sw: 300, sh: 200 });
	});

	it('pans to the edges with offsets of -1 and 1', () => {
		const image = { width: 1200, height: 400 };

		expect(coverSourceRect(image, box, { x: -1, y: 0, zoom: 1 }).sx).toBe(0);
		expect(coverSourceRect(image, box, { x: 1, y: 0, zoom: 1 }).sx).toBe(600);
	});

	it('zooms into the center', () => {
		expect(coverSourceRect({ width: 600, height: 400 }, box, { x: 0, y: 0, zoom: 2 })).toEqual({
			sx: 150,
			sy: 100,
			sw: 300,
			sh: 200,
		});
	});

	it('clamps out-of-range crops so the window never leaves the image', () => {
		const rect = coverSourceRect({ width: 600, height: 400 }, box, { x: 5, y: -5, zoom: 2 });

		expect(rect).toEqual({ sx: 300, sy: 0, sw: 300, sh: 200 });
	});
});

describe('panCrop', () => {
	it('moves the window opposite to the drag, in normalized units', () => {
		// 1200x400 into 600x400: 600 px of horizontal room, half of it each side.
		const crop = panCrop(DEFAULT_CROP, { dx: 150, dy: 0 }, { width: 1200, height: 400 }, box);

		expect(crop).toEqual({ x: -0.5, y: 0, zoom: 1 });
	});

	it('ignores movement along an axis with no room to pan', () => {
		const crop = panCrop(DEFAULT_CROP, { dx: 0, dy: 50 }, { width: 1200, height: 400 }, box);

		expect(crop).toEqual(DEFAULT_CROP);
	});

	it('accounts for zoom and clamps at the edges', () => {
		// 600x400 at zoom 2: scale 2, so 100 image px (200 box px) of vertical room each side.
		const image = { width: 600, height: 400 };

		expect(panCrop({ x: 0, y: 0, zoom: 2 }, { dx: 0, dy: -100 }, image, box)).toEqual({ x: 0, y: 0.5, zoom: 2 });
		expect(panCrop({ x: 0, y: 0, zoom: 2 }, { dx: -10_000, dy: 0 }, image, box)).toEqual({ x: 1, y: 0, zoom: 2 });
	});
});
