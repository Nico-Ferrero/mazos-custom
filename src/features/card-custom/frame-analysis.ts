import { scaleBox, templateScale, type Box, type FrameTemplate } from './frame-templates';
import { getNameLayout } from './title-fit';

// Pixel analysis of the original card image, so the edits line up with the actual printing:
// Scryfall's scans of older sets sit a few pixels off the digital renders the templates were
// calibrated on. Pure functions over raw RGBA pixels (no canvas), all in image pixels.

export interface ImageDataLike {
	width: number;
	height: number;
	data: Uint8ClampedArray;
}

export type RGB = [number, number, number];

function luminance(img: ImageDataLike, x: number, y: number): number {
	const i = (y * img.width + x) * 4;
	return 0.299 * img.data[i] + 0.587 * img.data[i + 1] + 0.114 * img.data[i + 2];
}

function rgb(img: ImageDataLike, x: number, y: number): RGB {
	const i = (y * img.width + x) * 4;
	return [img.data[i], img.data[i + 1], img.data[i + 2]];
}

// ---------------------------------------------------------------------------------------------
// Art window

// The art's black border: near-black pixels, 2-3 px thick on real cards.
const BORDER_LUMINANCE = 40;
const BORDER_START = 0.85;
const BORDER_CONTINUE = 0.5;
const MAX_BORDER = 3;
// How far outside (and inside) the nominal edge the border is searched for.
const SEARCH_OUTSIDE = 9;
const SEARCH_INSIDE = 2;

export interface ArtWindow {
	box: Box;
	// 0-4: how many edges were found in the pixels (the rest fall back to the template).
	detectedEdges: number;
}

// Fraction of near-black pixels along one line (a column for vertical edges, a row for horizontal).
function darkFraction(img: ImageDataLike, line: number, vertical: boolean, from: number, to: number): number {
	let dark = 0;
	let total = 0;
	for (let along = Math.round(from); along <= Math.round(to); along += 2) {
		const lum = vertical ? luminance(img, line, along) : luminance(img, along, line);
		if (lum < BORDER_LUMINANCE) dark += 1;
		total += 1;
	}
	return total ? dark / total : 0;
}

// Looks around the nominal edge (step +1 or -1 points into the art) for the border line and
// returns the first art pixel past it; undefined when no border is there. When several dark
// lines are in range (e.g. the title bar's outline above the art), the one nearest the art wins.
function findEdge(
	img: ImageDataLike,
	nominal: number,
	step: 1 | -1,
	vertical: boolean,
	span: [number, number],
): number | undefined {
	const limit = vertical ? img.width : img.height;
	const at = (offset: number) => Math.round(nominal) + step * offset;
	const fraction = (offset: number) => {
		const line = at(offset);
		return line >= 0 && line < limit ? darkFraction(img, line, vertical, span[0], span[1]) : 0;
	};

	let edge: number | undefined;
	let offset = -SEARCH_OUTSIDE;
	while (offset <= SEARCH_INSIDE) {
		// Past the nominal edge only a border not found yet counts; deeper dark lines are art.
		if (edge !== undefined && offset >= 0) break;
		if (fraction(offset) < BORDER_START) {
			offset += 1;
			continue;
		}
		const start = offset;
		let end = offset;
		while (end - start + 1 < MAX_BORDER && fraction(end + 1) >= BORDER_CONTINUE) end += 1;
		// A run that starts at the window's outer edge is a dark frame, not the border line.
		if (start > -SEARCH_OUTSIDE) edge = at(end + 1);
		offset = end + 1;
	}
	return edge;
}

export function detectArtWindow(img: ImageDataLike, template: FrameTemplate): ArtWindow {
	const scaled = scaleBox(template.artBox, templateScale(template, img.height));
	const nominal: Box = {
		x: Math.round(scaled.x),
		y: Math.round(scaled.y),
		w: Math.round(scaled.x + scaled.w) - Math.round(scaled.x),
		h: Math.round(scaled.y + scaled.h) - Math.round(scaled.y),
	};
	const right = nominal.x + nominal.w - 1;
	const bottom = nominal.y + nominal.h - 1;
	// Sample the middle of each edge, away from the corners.
	const rows: [number, number] = [nominal.y + nominal.h * 0.2, nominal.y + nominal.h * 0.8];
	const cols: [number, number] = [nominal.x + nominal.w * 0.2, nominal.x + nominal.w * 0.8];

	const left = findEdge(img, nominal.x, 1, true, rows);
	const rightEdge = findEdge(img, right, -1, true, rows);
	const top = findEdge(img, nominal.y, 1, false, cols);
	const bottomEdge = findEdge(img, bottom, -1, false, cols);

	const x0 = left ?? nominal.x;
	const y0 = top ?? nominal.y;
	const x1 = rightEdge !== undefined ? rightEdge + 1 : nominal.x + nominal.w;
	const y1 = bottomEdge !== undefined ? bottomEdge + 1 : nominal.y + nominal.h;
	const detectedEdges = [left, rightEdge, top, bottomEdge].filter((edge) => edge !== undefined).length;
	return { box: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }, detectedEdges };
}

// ---------------------------------------------------------------------------------------------
// Title bar

export interface CoverRow {
	y: number;
	left: RGB;
	right: RGB;
}

// The rectangle that hides the printed name, painted row by row from the bar's own colors.
export interface NameCover {
	x0: number;
	x1: number;
	top: number;
	bottom: number;
	// Amplitude of the bar's grain, to keep the patch from looking flat.
	noise: number;
	rows: CoverRow[];
}

export interface TitleAnalysis {
	inkLeft: number;
	inkRight: number;
	inkTop: number;
	inkBottom: number;
	// y just below the last full row of the letters.
	baseline: number;
	textColor: RGB;
	// x where the mana cost starts, in image px.
	manaLeft: number;
	cover: NameCover;
}

// Text is black on every 2015 bar color: "ink" is anything much darker than the bar.
const INK_RATIO = 0.55;
const CORE_INK_RATIO = 0.3;
const BAR_EDGE_RATIO = 0.6;
const BASELINE_RATIO = 0.45;
const MAX_NOISE = 6;
// Pixels averaged on each side of the cover for its colors.
const SAMPLE_WIDTH = 4;

function quantile(values: number[], q: number): number {
	const sorted = [...values].sort((a, b) => a - b);
	return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))] ?? 0;
}

function median(values: number[]): number {
	return quantile(values, 0.5);
}

function average(colors: RGB[]): RGB {
	const sum = colors.reduce<RGB>((acc, c) => [acc[0] + c[0], acc[1] + c[1], acc[2] + c[2]], [0, 0, 0]);
	return sum.map((v) => Math.round(v / Math.max(1, colors.length))) as RGB;
}

export function analyzeTitleBar(img: ImageDataLike, template: FrameTemplate, manaSymbols: number): TitleAnalysis | null {
	const scale = templateScale(template, img.height);
	const bar = scaleBox(template.titleBar, scale);
	const layout = getNameLayout(template, manaSymbols);
	const manaLeft = layout.manaLeft * scale;
	const px = (value: number) => Math.round(value * scale);

	// Pass 1: columns with ink in the band every name crosses (its x-height), left of the mana cost.
	const bandTop = Math.round(bar.y + bar.h * 0.25);
	const bandBottom = Math.round(bar.y + bar.h * 0.8);
	const colFrom = Math.round(template.nameBox.x * scale) - px(10);
	const colTo = Math.floor(manaLeft) - px(6);
	const bandLum: number[] = [];
	for (let y = bandTop; y <= bandBottom; y += 2) for (let x = colFrom; x <= colTo; x += 3) bandLum.push(luminance(img, x, y));
	const background = median(bandLum);
	const inkLimit = background * INK_RATIO;

	const inkColumns: number[] = [];
	for (let x = colFrom; x <= colTo; x++) {
		let count = 0;
		for (let y = bandTop; y <= bandBottom; y++) if (luminance(img, x, y) < inkLimit) count += 1;
		if (count >= 2) inkColumns.push(x);
	}
	if (inkColumns.length === 0) return null;
	const inkLeft = inkColumns[0];
	const inkRight = inkColumns[inkColumns.length - 1];

	// Pass 2: the bar's inner top and bottom, along a clean column next to the name.
	const afterName = inkRight + px(5);
	const cleanX = afterName < manaLeft - px(2) ? afterName : Math.max(0, inkLeft - px(3));
	const middle = Math.round(bar.y + bar.h / 2);
	const barLimit = background * BAR_EDGE_RATIO;
	let barTop = middle;
	while (barTop > bar.y - px(8) && luminance(img, cleanX, barTop - 1) >= barLimit) barTop -= 1;
	let barBottom = middle;
	while (barBottom < bar.y + bar.h + px(8) && luminance(img, cleanX, barBottom + 1) >= barLimit) barBottom += 1;

	// Pass 3: the rows the letters occupy, their baseline and color.
	const rowCounts: number[] = [];
	const core: RGB[] = [];
	for (let y = barTop; y <= barBottom; y++) {
		let count = 0;
		for (let x = inkLeft; x <= inkRight; x++) {
			const lum = luminance(img, x, y);
			if (lum < inkLimit) count += 1;
			if (lum < background * CORE_INK_RATIO) core.push(rgb(img, x, y));
		}
		rowCounts.push(count);
	}
	// Ignore specks of the bar's texture: a row needs a few dark pixels to count as lettering.
	const minRowInk = Math.max(2, Math.max(...rowCounts) * 0.02);
	const inkRows = rowCounts.flatMap((count, i) => (count >= minRowInk ? [barTop + i] : []));
	if (inkRows.length === 0) return null;
	const inkTop = inkRows[0];
	const inkBottom = inkRows[inkRows.length - 1];
	const fullRow = Math.max(...rowCounts) * BASELINE_RATIO;
	let baselineRow = inkTop;
	rowCounts.forEach((count, i) => {
		if (count >= fullRow) baselineRow = barTop + i;
	});

	// The cover: a few px around the letters, inside the bar, sampled just outside on each row.
	const x0 = Math.max(SAMPLE_WIDTH, inkLeft - px(3));
	const x1 = Math.min(Math.floor(manaLeft) - SAMPLE_WIDTH - 2, inkRight + px(3));
	const top = Math.max(barTop, inkTop - px(2));
	const bottom = Math.min(barBottom, inkBottom + px(2));
	const cover = sampleCover(img, { x0, x1, top, bottom }, Math.min(x1 + px(10), Math.floor(manaLeft) - 1));

	return {
		inkLeft,
		inkRight,
		inkTop,
		inkBottom,
		baseline: baselineRow + 1,
		textColor: core.length ? average(core) : [20, 20, 20],
		manaLeft,
		cover,
	};
}

// Samples the bar just outside a cover rectangle, row by row. `grainEnd` bounds the clean strip
// right of the cover whose texture sets the grain.
function sampleCover(
	img: ImageDataLike,
	{ x0, x1, top, bottom }: Pick<NameCover, 'x0' | 'x1' | 'top' | 'bottom'>,
	grainEnd: number,
): NameCover {
	// Grain: mean difference between neighbouring pixels in the clean strip after the text.
	let diff = 0;
	let samples = 0;
	for (let y = top; y <= bottom; y++) {
		for (let x = x1 + 1; x < grainEnd; x++) {
			diff += Math.abs(luminance(img, x + 1, y) - luminance(img, x, y));
			samples += 1;
		}
	}
	const noise = samples ? Math.min(MAX_NOISE, diff / samples / 2) : 0;

	// Each row blends between the bar's colors just outside the cover. Textured (scanned) bars
	// are smoothed over a few rows so their grain does not turn into horizontal stripes.
	const sampleAt = (x: number, y: number) =>
		average(Array.from({ length: SAMPLE_WIDTH }, (_, i) => rgb(img, x + i, y)));
	const radius = noise > 1 ? 2 : 0;
	const rows: CoverRow[] = [];
	for (let y = top; y <= bottom; y++) {
		const from = Math.max(top, y - radius);
		const to = Math.min(bottom, y + radius);
		const span = Array.from({ length: to - from + 1 }, (_, i) => from + i);
		rows.push({
			y,
			left: average(span.map((row) => sampleAt(x0 - SAMPLE_WIDTH, row))),
			right: average(span.map((row) => sampleAt(x1 + 1, row))),
		});
	}
	return { x0, x1, top, bottom, noise, rows };
}

// ---------------------------------------------------------------------------------------------
// Type line

export interface TypeLineAnalysis {
	inkLeft: number;
	inkRight: number;
	// y just below the last full row of the letters.
	baseline: number;
	textColor: RGB;
	// x where the set symbol starts (the bar's end when none is printed); never painted over.
	symbolLeft: number;
	cover: NameCover;
}

// A frame line (or the bar's dark outline) is dark most of the way across; scans soften it.
// Only rows near the bar's edges are tested, where no lettering reaches.
const FRAME_ROW_RATIO = 0.3;
// How far from the bar's nominal end (plus margin) its dark right edge may reach.
const FRAME_EDGE_MAX = 30;
// Blank columns tolerated inside the set symbol; the type ends further away from it (9+ px).
const SYMBOL_GAP = 2;

export function analyzeTypeLine(img: ImageDataLike, template: FrameTemplate): TypeLineAnalysis | null {
	const scale = templateScale(template, img.height);
	const bar = scaleBox(template.typeBar, scale);
	const { typeLine } = template;
	const px = (value: number) => Math.round(value * scale);
	const capHeight = px(typeLine.capHeight);
	const barRight = Math.min(img.width - 1, Math.round(bar.x + bar.w) + px(6));

	// Pass 1: the bar's brightness, from the area the text shares with it (the symbol sits further
	// right). A high quantile, as a long type line can cover most of that area.
	const colFrom = Math.round(typeLine.left * scale) - px(7);
	const textTo = Math.round(bar.x + bar.w * 0.8);
	const lums: number[] = [];
	for (let y = Math.round(bar.y + bar.h * 0.15); y <= Math.round(bar.y + bar.h * 0.85); y += 2)
		for (let x = colFrom; x <= textTo; x += 3) lums.push(luminance(img, x, y));
	const background = quantile(lums, 0.85);
	const inkLimit = background * INK_RATIO;
	const isInk = (x: number, y: number) => luminance(img, x, y) < inkLimit;

	// Pass 2: the bar's rows, bounded by the frame lines nearest its nominal edges (the letters
	// stay well inside them).
	const isFrameRow = (y: number) => {
		let dark = 0;
		let total = 0;
		for (let x = colFrom; x <= textTo; x += 2, total++) if (isInk(x, y)) dark += 1;
		return dark / total >= FRAME_ROW_RATIO;
	};
	const nominalTop = Math.round(bar.y);
	const nominalBottom = Math.round(bar.y + bar.h) - 1;
	let barTop = nominalTop;
	for (let y = nominalTop - px(8); y <= nominalTop + px(4); y++) if (isFrameRow(y)) barTop = y + 1;
	let barBottom = nominalBottom;
	for (let y = nominalBottom + px(8); y >= nominalBottom - px(4); y--) if (isFrameRow(y)) barBottom = y - 1;

	// Pass 3: the baseline, below the last row most letters reach (the bar's bevelled edges aside).
	const rowsFrom = barTop + px(3);
	const rowCounts: number[] = [];
	for (let y = rowsFrom; y <= barBottom - px(3); y++) {
		let count = 0;
		for (let x = colFrom; x <= textTo; x++) if (isInk(x, y)) count += 1;
		rowCounts.push(count);
	}
	const most = Math.max(...rowCounts);
	if (most < px(4)) return null;
	let baselineRow = -1;
	rowCounts.forEach((count, i) => {
		if (count >= most * BASELINE_RATIO) baselineRow = rowsFrom + i;
	});
	const baseline = baselineRow + 1;
	const capTop = baseline - capHeight;

	// Pass 4: the set symbol. Coming from the frame on the right, the first ink inside the bar
	// is either the symbol or, when none is printed, the end of the type. Its outline leaves no
	// blank column, so the blob ends at the first real gap; it is the symbol when it reaches
	// above the letters. Should the symbol touch the bar's edge, the clean column found is left
	// of it, which keeps it safe all the same.
	const columnInk = (x: number, from: number, to: number) => {
		let count = 0;
		for (let y = from; y <= to; y++) if (isInk(x, y)) count += 1;
		return count;
	};
	const rowsTop = barTop + 2;
	const rowsBottom = barBottom - 2;
	// Past a light frame (artifacts, lands) come the bar's dark, bevelled right end and then the
	// first clean column inside the bar.
	const edgeLimit = barRight - px(FRAME_EDGE_MAX);
	let interiorRight = barRight;
	while (interiorRight > edgeLimit && columnInk(interiorRight, rowsTop, rowsBottom) === 0) interiorRight -= 1;
	while (interiorRight > edgeLimit && columnInk(interiorRight, rowsTop, rowsBottom) > 0) interiorRight -= 1;
	let blobRight = interiorRight;
	while (blobRight > textTo && columnInk(blobRight, rowsTop, rowsBottom) === 0) blobRight -= 1;
	let blobLeft = blobRight;
	for (let x = blobRight - 1, gap = 0; x > textTo && gap <= px(SYMBOL_GAP); x--) {
		if (columnInk(x, rowsTop, rowsBottom) > 0) {
			blobLeft = x;
			gap = 0;
		} else {
			gap += 1;
		}
	}
	const aboveText = [Math.max(rowsTop, capTop - px(8)), capTop - px(3)] as const;
	let tall = false;
	for (let x = blobLeft; x <= blobRight && !tall; x++) tall = columnInk(x, ...aboveText) > 0;
	const symbolLeft = tall ? blobLeft : interiorRight;

	// Pass 5: the printed type's columns, left of the symbol.
	const inkColumns: number[] = [];
	for (let x = colFrom; x < symbolLeft - px(3); x++) if (columnInk(x, capTop, baseline - 1) >= 3) inkColumns.push(x);
	if (inkColumns.length === 0) return null;
	const inkLeft = inkColumns[0];
	const inkRight = inkColumns[inkColumns.length - 1];

	const core: RGB[] = [];
	for (let y = capTop; y < baseline; y++)
		for (let x = inkLeft; x <= inkRight; x++) if (luminance(img, x, y) < background * CORE_INK_RATIO) core.push(rgb(img, x, y));

	// The cover spans ascenders to descenders, inside the bar and clear of the symbol.
	const x0 = Math.max(SAMPLE_WIDTH, inkLeft - px(3));
	const x1 = Math.min(symbolLeft - SAMPLE_WIDTH - px(3), inkRight + px(3));
	const top = Math.max(barTop + 1, capTop - px(3));
	const bottom = Math.min(barBottom - 1, baseline + px(8));
	const cover = sampleCover(img, { x0, x1, top, bottom }, Math.min(x1 + px(10), symbolLeft - px(2)));

	return {
		inkLeft,
		inkRight,
		baseline,
		textColor: core.length ? average(core) : [20, 20, 20],
		symbolLeft,
		cover,
	};
}

// Small seeded PRNG so the same card always renders the same grain.
function mulberry32(seed: number) {
	let state = seed >>> 0;
	return () => {
		state = (state + 0x6d2b79f5) >>> 0;
		let t = state;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

export interface PixelPatch {
	x: number;
	y: number;
	width: number;
	height: number;
	data: Uint8ClampedArray<ArrayBuffer>;
}

// RGBA pixels for the cover: each row blends from its left sample to its right sample, plus grain.
export function buildNameCover(cover: NameCover, seed = 1): PixelPatch {
	const width = cover.x1 - cover.x0 + 1;
	const height = cover.bottom - cover.top + 1;
	const data = new Uint8ClampedArray(width * height * 4);
	const random = mulberry32(seed);
	cover.rows.forEach((row, r) => {
		for (let c = 0; c < width; c++) {
			const t = width > 1 ? c / (width - 1) : 0;
			const grain = cover.noise ? (random() + random() - 1) * 2 * cover.noise : 0;
			const i = (r * width + c) * 4;
			for (let k = 0; k < 3; k++) data[i + k] = Math.round(row.left[k] + (row.right[k] - row.left[k]) * t + grain);
			data[i + 3] = 255;
		}
	});
	return { x: cover.x0, y: cover.top, width, height, data };
}
