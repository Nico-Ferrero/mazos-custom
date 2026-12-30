import { describe, expect, it } from 'vitest';
import { analyzeTitleBar, analyzeTypeLine, buildNameCover, detectArtWindow, type ImageDataLike } from './frame-analysis';
import { getFrameTemplate } from './frame-templates';

type RGB = [number, number, number];

function image(width: number, height: number, color: RGB): ImageDataLike {
	const data = new Uint8ClampedArray(width * height * 4);
	for (let i = 0; i < width * height; i++) data.set([...color, 255], i * 4);
	return { width, height, data };
}

function fillRect(img: ImageDataLike, x: number, y: number, w: number, h: number, color: RGB) {
	for (let row = y; row < y + h; row++)
		for (let col = x; col < x + w; col++) img.data.set([...color, 255], (row * img.width + col) * 4);
}

function pixel(img: { width: number; data: Uint8ClampedArray }, x: number, y: number): RGB {
	const i = (y * img.width + x) * 4;
	return [img.data[i], img.data[i + 1], img.data[i + 2]];
}

const template = getFrameTemplate('2015', 'normal')!;
const BLUE: RGB = [0, 118, 180];
const BAR: RGB = [170, 206, 227];
const INK: RGB = [20, 18, 22];

// A 745x1040 card whose art window is framed by a 3 px black line at the given offset.
function cardWithArtWindow(dx = 0, dy = 0) {
	const img = image(745, 1040, BLUE);
	const { x, y, w, h } = template.artBox;
	fillRect(img, x - 3 + dx, y - 3 + dy, w + 6, h + 6, [5, 5, 5]);
	fillRect(img, x + dx, y + dy, w, h, [120, 90, 60]);
	return img;
}

describe('detectArtWindow', () => {
	it('finds the nominal art window on a digital render', () => {
		const result = detectArtWindow(cardWithArtWindow(), template);

		expect(result.box).toEqual(template.artBox);
		expect(result.detectedEdges).toBe(4);
	});

	it('follows a scan that is a few pixels off', () => {
		const result = detectArtWindow(cardWithArtWindow(-3, -4), template);

		expect(result.box).toEqual({ ...template.artBox, x: template.artBox.x - 3, y: template.artBox.y - 4 });
	});

	it('picks the border nearest the art when another dark line is close (the title bar outline)', () => {
		const img = cardWithArtWindow();
		const { x, y, w } = template.artBox;
		fillRect(img, x - 3, y - 9, w + 6, 2, [5, 5, 5]);

		const result = detectArtWindow(img, template);

		expect(result.box).toEqual(template.artBox);
		expect(result.detectedEdges).toBe(4);
	});

	it('keeps a dark art next to the border inside the window', () => {
		const img = cardWithArtWindow();
		const { x, y, h } = template.artBox;
		fillRect(img, x, y, 20, h, [10, 10, 10]);

		expect(detectArtWindow(img, template).box.x).toBeLessThanOrEqual(x + 4);
	});

	it('falls back to the nominal window when there is no border', () => {
		const result = detectArtWindow(image(745, 1040, [120, 90, 60]), template);

		expect(result.box).toEqual(template.artBox);
		expect(result.detectedEdges).toBe(0);
	});

	it('uses the same geometry for 744 px wide digital renders', () => {
		const result = detectArtWindow(image(744, 1040, [120, 90, 60]), template);

		expect(result.box).toEqual(template.artBox);
	});

	it('scales the geometry with the image height', () => {
		const result = detectArtWindow(image(372, 520, [120, 90, 60]), template);

		expect(result.box).toEqual({ x: 29, y: 59, w: 314, h: 230 });
	});
});

// A title bar with a black "name" block from x 64 to 300 on rows 64..92 and one mana symbol.
function cardWithTitle() {
	const img = image(745, 1040, BLUE);
	fillRect(img, 48, 50, 652, 2, [6, 7, 8]);
	fillRect(img, 50, 52, 648, 52, BAR);
	fillRect(img, 48, 104, 652, 7, [6, 7, 8]);
	fillRect(img, 64, 64, 237, 29, INK);
	fillRect(img, 652, 60, 34, 34, [30, 30, 30]);
	return img;
}

describe('analyzeTitleBar', () => {
	it('finds the extent, baseline and color of the printed name', () => {
		const analysis = analyzeTitleBar(cardWithTitle(), template, 1);

		expect(analysis).toMatchObject({
			inkLeft: 64,
			inkRight: 300,
			inkTop: 64,
			inkBottom: 92,
			baseline: 93,
			textColor: INK,
		});
	});

	it('samples the bar color on both sides of the name for every covered row', () => {
		const analysis = analyzeTitleBar(cardWithTitle(), template, 1)!;

		expect(analysis.cover.x0).toBeLessThan(64);
		expect(analysis.cover.x1).toBeGreaterThan(300);
		expect(analysis.cover.x1).toBeLessThan(652);
		expect(analysis.cover.top).toBeLessThan(64);
		expect(analysis.cover.bottom).toBeGreaterThan(92);
		expect(analysis.cover.rows.every((row) => row.left.every((v, i) => Math.abs(v - BAR[i]) <= 1))).toBe(true);
	});

	it('returns null when the bar has no printed name', () => {
		const img = cardWithTitle();
		fillRect(img, 50, 52, 600, 52, BAR);

		expect(analyzeTitleBar(img, template, 1)).toBeNull();
	});
});

// A type bar with a black "type" block from x 65 to 250 on caps rows 600..623 (baseline 624),
// a descender down to 629 and a set symbol that fills most of the bar's height.
function cardWithTypeLine({ dx = 0, dy = 0, symbolLeft = 640 } = {}) {
	const img = image(745, 1040, BLUE);
	fillRect(img, 48 + dx, 586 + dy, 652, 6, [6, 7, 8]);
	fillRect(img, 54 + dx, 592 + dy, 640, 46, BAR);
	fillRect(img, 48 + dx, 638 + dy, 652, 6, [6, 7, 8]);
	fillRect(img, 65 + dx, 600 + dy, 186, 24, INK);
	fillRect(img, 200 + dx, 624 + dy, 6, 6, INK);
	fillRect(img, symbolLeft + dx, 594 + dy, 688 - symbolLeft, 40, [25, 25, 25]);
	return img;
}

describe('analyzeTypeLine', () => {
	it('finds the printed type, its baseline and color, and where the set symbol starts', () => {
		const analysis = analyzeTypeLine(cardWithTypeLine(), template);

		expect(analysis).toMatchObject({
			inkLeft: 65,
			inkRight: 250,
			baseline: 624,
			symbolLeft: 640,
			textColor: INK,
		});
	});

	it('keeps the set symbol apart from type text that runs close to it', () => {
		const img = cardWithTypeLine();
		fillRect(img, 251, 600, 380, 24, INK);

		const analysis = analyzeTypeLine(img, template);

		expect(analysis?.inkRight).toBe(630);
		expect(analysis?.symbolLeft).toBe(640);
	});

	it('follows a scan that sits a few pixels off', () => {
		const analysis = analyzeTypeLine(cardWithTypeLine({ dx: 2, dy: 3 }), template);

		expect(analysis).toMatchObject({ inkLeft: 67, baseline: 627, symbolLeft: 642 });
	});

	it('covers the printed text without reaching the set symbol', () => {
		const img = cardWithTypeLine();
		fillRect(img, 251, 600, 380, 24, INK);

		const { cover } = analyzeTypeLine(img, template)!;

		expect(cover.x0).toBeLessThan(65);
		expect(cover.x1).toBeGreaterThan(630);
		expect(cover.x1).toBeLessThan(640 - 4);
		expect(cover.top).toBeLessThan(600);
		expect(cover.bottom).toBeGreaterThanOrEqual(629);
		expect(cover.bottom).toBeLessThan(638);
		expect(cover.rows.every((row) => row.left.every((v, i) => Math.abs(v - BAR[i]) <= 1))).toBe(true);
		expect(cover.rows.every((row) => row.right.every((v, i) => Math.abs(v - BAR[i]) <= 1))).toBe(true);
	});

	it('uses the bar end when no set symbol is printed', () => {
		const img = cardWithTypeLine();
		fillRect(img, 640, 592, 54, 46, BAR);

		expect(analyzeTypeLine(img, template)?.symbolLeft).toBeGreaterThanOrEqual(688);
	});

	it('returns null when the bar has no printed type', () => {
		const img = cardWithTypeLine();
		fillRect(img, 54, 592, 580, 46, BAR);

		expect(analyzeTypeLine(img, template)).toBeNull();
	});
});

describe('buildNameCover', () => {
	it('blends each row from the left sample to the right sample', () => {
		const cover = {
			x0: 10,
			x1: 14,
			top: 5,
			bottom: 6,
			noise: 0,
			rows: [
				{ y: 5, left: [0, 0, 0] as RGB, right: [100, 200, 40] as RGB },
				{ y: 6, left: [10, 10, 10] as RGB, right: [10, 10, 10] as RGB },
			],
		};

		const patch = buildNameCover(cover);

		expect(patch).toMatchObject({ x: 10, y: 5, width: 5, height: 2 });
		expect(pixel(patch, 0, 0)).toEqual([0, 0, 0]);
		expect(pixel(patch, 2, 0)).toEqual([50, 100, 20]);
		expect(pixel(patch, 4, 0)).toEqual([100, 200, 40]);
		expect(pixel(patch, 3, 1)).toEqual([10, 10, 10]);
		expect(patch.data[3]).toBe(255);
	});

	it('adds deterministic grain matching the bar texture', () => {
		const cover = { x0: 0, x1: 99, top: 0, bottom: 0, noise: 6, rows: [{ y: 0, left: [100, 100, 100] as RGB, right: [100, 100, 100] as RGB }] };

		const first = buildNameCover(cover);
		const second = buildNameCover(cover);
		const values = Array.from({ length: 100 }, (_, x) => first.data[x * 4]);

		expect(first.data).toEqual(second.data);
		expect(new Set(values).size).toBeGreaterThan(3);
		expect(Math.max(...values.map((v) => Math.abs(v - 100)))).toBeLessThanOrEqual(12);
	});
});
