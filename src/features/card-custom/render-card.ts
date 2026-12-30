import '@fontsource-variable/vollkorn/wght.css';
import type { ArtCrop } from '@/features/decks/deck.types';
import { coverSourceRect } from './crop-geometry';
import {
	analyzeTitleBar,
	analyzeTypeLine,
	buildNameCover,
	detectArtWindow,
	type ArtWindow,
	type NameCover,
	type TitleAnalysis,
	type TypeLineAnalysis,
} from './frame-analysis';
import { scaleBox, templateScale, type Box, type FrameTemplate } from './frame-templates';
import { countManaSymbols, fitTitleText } from './title-fit';

// Draws a home-play proxy: the original card image with only the art, the name and/or the
// subtypes replaced.

export type DrawableImage = HTMLImageElement | ImageBitmap | HTMLCanvasElement | OffscreenCanvas;
export type AnyCanvas = HTMLCanvasElement | OffscreenCanvas;
export type Context2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

// A free, heavy display serif close in feel to the printed title font (which is proprietary).
export const TITLE_FONT_FAMILY = '"Vollkorn Variable", Georgia, serif';
const TITLE_FONT_WEIGHT = 700;
// Calibrated by eye against the printed type line: a touch lighter than the name.
const TYPE_FONT_WEIGHT = 680;
const TYPE_LEFT_NUDGE = 1.5;
const MIN_SIZE_RATIO = 0.72;
const MIN_SCALE_X = 0.82;

export interface RenderCustomCardInput {
	baseImage: DrawableImage;
	template: FrameTemplate;
	manaCost?: string;
	// New name; omitted (or blank) keeps the printed one.
	name?: string;
	// Full type line to print ("Legendary Creature — Phyrexian Overlord"); omitted keeps the printed one.
	typeLine?: string;
	art?: { image: DrawableImage; crop: ArtCrop };
	// Drawn into this canvas when given (resized to the base image), otherwise a new one.
	canvas?: AnyCanvas;
}

export interface RenderCustomCardResult {
	canvas: AnyCanvas;
	// The art window in canvas pixels, e.g. for dragging the art in a preview.
	artBox: Box;
	warnings: string[];
}

export function sizeOf(image: DrawableImage) {
	if (typeof HTMLImageElement !== 'undefined' && image instanceof HTMLImageElement) {
		return { width: image.naturalWidth, height: image.naturalHeight };
	}
	return { width: image.width, height: image.height };
}

export function createCanvas(width: number, height: number): AnyCanvas {
	if (typeof document !== 'undefined') {
		const canvas = document.createElement('canvas');
		canvas.width = width;
		canvas.height = height;
		return canvas;
	}
	return new OffscreenCanvas(width, height);
}

export function context(canvas: AnyCanvas): Context2D {
	const ctx = canvas.getContext('2d', { willReadFrequently: true }) as Context2D | null;
	if (!ctx) throw new Error('Canvas 2D is not available.');
	return ctx;
}

interface FrameAnalysis {
	art: ArtWindow;
	title: TitleAnalysis | null;
	typeLine: TypeLineAnalysis | null;
}

// Analysis depends only on the base image (and mana cost), so it is computed once per image.
const analysisCache = new WeakMap<object, Map<string, FrameAnalysis>>();

function analyze(ctx: Context2D, base: object, template: FrameTemplate, width: number, height: number, manaSymbols: number) {
	const key = `${template.id}|${manaSymbols}`;
	let byKey = analysisCache.get(base);
	const cached = byKey?.get(key);
	if (cached) return cached;
	const pixels = ctx.getImageData(0, 0, width, height);
	const result: FrameAnalysis = {
		art: detectArtWindow(pixels, template),
		title: analyzeTitleBar(pixels, template, manaSymbols),
		typeLine: analyzeTypeLine(pixels, template),
	};
	if (!byKey) analysisCache.set(base, (byKey = new Map()));
	byKey.set(key, result);
	return result;
}

function drawArt(ctx: Context2D, box: Box, art: NonNullable<RenderCustomCardInput['art']>) {
	const size = sizeOf(art.image);
	const { sx, sy, sw, sh } = coverSourceRect(size, box, art.crop);
	ctx.save();
	ctx.beginPath();
	ctx.rect(box.x, box.y, box.w, box.h);
	ctx.clip();
	ctx.imageSmoothingQuality = 'high';
	ctx.drawImage(art.image, sx, sy, sw, sh, box.x, box.y, box.w, box.h);
	ctx.restore();
}

function font(size: number, weight = TITLE_FONT_WEIGHT) {
	return `${weight} ${size}px ${TITLE_FONT_FAMILY}`;
}

interface TextLine {
	text: string;
	weight: number;
	// Height of the printed capitals, x of the first letter's ink and the baseline, in image px.
	capHeight: number;
	left: number;
	baseline: number;
	// The text shrinks, then condenses, to end before this x.
	maxRight: number;
	// Nothing is drawn outside this box.
	clip: Box;
	color: TitleAnalysis['textColor'];
	cover: NameCover;
}

// Hides the printed text with the bar's own colors and sets the new text in its place.
function drawTextLine(ctx: Context2D, line: TextLine) {
	const cover = buildNameCover(line.cover);
	ctx.putImageData(new ImageData(cover.data, cover.width, cover.height), cover.x, cover.y);

	// Size the font so its capitals match the printed ones.
	ctx.font = font(100, line.weight);
	const capRatio = ctx.measureText('H').actualBoundingBoxAscent / 100 || 0.66;
	const baseSize = line.capHeight / capRatio;
	const fit = fitTitleText({
		maxWidth: line.maxRight - line.left,
		baseSize,
		minSize: baseSize * MIN_SIZE_RATIO,
		minScaleX: MIN_SCALE_X,
		measure: (size) => {
			ctx.font = font(size, line.weight);
			return ctx.measureText(line.text).width;
		},
	});

	ctx.save();
	ctx.beginPath();
	ctx.rect(line.clip.x, line.clip.y, line.clip.w, line.clip.h);
	ctx.clip();
	ctx.font = font(fit.size, line.weight);
	ctx.textBaseline = 'alphabetic';
	ctx.textAlign = 'left';
	ctx.fillStyle = `rgb(${line.color.join(' ')})`;
	// Line the first letter's ink up with where the printed text started.
	const bearing = ctx.measureText(line.text).actualBoundingBoxLeft;
	ctx.translate(line.left + bearing * fit.scaleX, line.baseline);
	ctx.scale(fit.scaleX, 1);
	ctx.fillText(line.text, 0, 0);
	ctx.restore();
}

function drawName(ctx: Context2D, name: string, title: TitleAnalysis, template: FrameTemplate, scale: number) {
	const bar = scaleBox(template.titleBar, scale);
	const clipLeft = title.inkLeft - 6 * scale;
	drawTextLine(ctx, {
		text: name,
		weight: TITLE_FONT_WEIGHT,
		capHeight: template.title.capHeight * scale,
		left: title.inkLeft,
		baseline: title.baseline,
		maxRight: title.manaLeft - template.title.manaGap * scale,
		clip: { x: clipLeft, y: bar.y - 4 * scale, w: title.manaLeft - 2 * scale - clipLeft, h: bar.h + 8 * scale },
		color: title.textColor,
		cover: title.cover,
	});
}

function drawTypeLine(ctx: Context2D, typeLine: string, analysis: TypeLineAnalysis, template: FrameTemplate, scale: number) {
	const capHeight = template.typeLine.capHeight * scale;
	const clipLeft = analysis.inkLeft - 6 * scale;
	const clipTop = analysis.baseline - capHeight - 8 * scale;
	drawTextLine(ctx, {
		text: typeLine,
		weight: TYPE_FONT_WEIGHT,
		capHeight,
		// Vollkorn's thin serif tips read ~1.5 px right of the printed letters' solid edge.
		left: analysis.inkLeft - TYPE_LEFT_NUDGE * scale,
		baseline: analysis.baseline,
		maxRight: analysis.symbolLeft - template.typeLine.symbolGap * scale,
		// The set symbol is never painted over.
		clip: { x: clipLeft, y: clipTop, w: analysis.symbolLeft - 2 * scale - clipLeft, h: capHeight + 20 * scale },
		color: analysis.textColor,
		cover: analysis.cover,
	});
}

export function renderCustomCard(input: RenderCustomCardInput): RenderCustomCardResult {
	const { baseImage, template } = input;
	const { width, height } = sizeOf(baseImage);
	const canvas = input.canvas ?? createCanvas(width, height);
	if (canvas.width !== width) canvas.width = width;
	if (canvas.height !== height) canvas.height = height;
	const ctx = context(canvas);
	const scale = templateScale(template, height);
	const warnings: string[] = [];

	ctx.clearRect(0, 0, width, height);
	ctx.drawImage(baseImage, 0, 0, width, height);
	const analysis = analyze(ctx, baseImage, template, width, height, countManaSymbols(input.manaCost));
	if (analysis.art.detectedEdges < 3) warnings.push('The art window could not be found exactly; it may be slightly off.');

	if (input.art) drawArt(ctx, analysis.art.box, input.art);

	const name = input.name?.trim();
	if (name) {
		if (analysis.title) drawName(ctx, name, analysis.title, template, scale);
		else warnings.push('The printed name could not be found, so it was left as it is.');
	}

	const typeLine = input.typeLine?.trim();
	if (typeLine) {
		if (analysis.typeLine) drawTypeLine(ctx, typeLine, analysis.typeLine, template, scale);
		else warnings.push('The printed type line could not be found, so it was left as it is.');
	}

	return { canvas, artBox: analysis.art.box, warnings };
}

export async function canvasToBlob(canvas: AnyCanvas, type = 'image/png', quality?: number): Promise<Blob> {
	if (typeof OffscreenCanvas !== 'undefined' && canvas instanceof OffscreenCanvas) {
		return canvas.convertToBlob({ type, quality });
	}
	return new Promise((resolve, reject) => {
		(canvas as HTMLCanvasElement).toBlob(
			(blob) => (blob ? resolve(blob) : reject(new Error('Could not encode the card image.'))),
			type,
			quality,
		);
	});
}

export async function renderCustomCardBlob(input: RenderCustomCardInput, type = 'image/png', quality?: number) {
	const { canvas } = renderCustomCard(input);
	return canvasToBlob(canvas, type, quality);
}

// Waits for the title font, so the first render does not fall back to Georgia.
export async function loadTitleFont(): Promise<void> {
	if (typeof document === 'undefined' || !document.fonts) return;
	try {
		await document.fonts.load(font(40), 'Ring of the Sun');
	} catch {
		// The fallback serif is acceptable.
	}
}

// Scryfall serves its images with CORS headers, so the canvas stays readable and exportable.
export function loadImage(url: string, signal?: AbortSignal): Promise<HTMLImageElement> {
	return new Promise((resolve, reject) => {
		const image = new Image();
		image.crossOrigin = 'anonymous';
		image.decoding = 'async';
		const abort = () => {
			image.src = '';
			reject(new DOMException('Aborted', 'AbortError'));
		};
		signal?.addEventListener('abort', abort, { once: true });
		image.onload = () => {
			signal?.removeEventListener('abort', abort);
			resolve(image);
		};
		image.onerror = () => {
			signal?.removeEventListener('abort', abort);
			reject(new Error('Could not load the card image.'));
		};
		image.src = url;
	});
}
