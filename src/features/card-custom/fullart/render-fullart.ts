import '@fontsource-variable/vollkorn/wght.css';
import '@fontsource-variable/vollkorn/wght-italic.css';
import type { ArtCrop, DeckCardSnapshot } from '@/features/decks/deck.types';
import { coverSourceRect } from '../crop-geometry';
import type { Box } from '../frame-templates';
import {
	context,
	createCanvas,
	sizeOf,
	TITLE_FONT_FAMILY,
	type AnyCanvas,
	type Context2D,
	type DrawableImage,
} from '../render-card';
import { fitTitleText } from '../title-fit';
import { computeFullArtPanels, FRAME, MAX_RULES_HEIGHT, type FullArtPanels } from './fullart-layout';
import {
	basicLandSymbol,
	darken,
	getCardAccent,
	getStatsBadge,
	MUTED_TEXT_COLOR,
	PANEL_TINT,
	rarityColor,
	TEXT_COLOR,
	withAlpha,
	type Accent,
	type StatsBadge,
} from './palette';
import { collectSymbolCodes, layoutRulesText, type LayoutLine, type RulesLayout } from './rules-layout';

// The Full art style: this app's own frame drawn entirely on canvas over art that covers the
// whole card. Smoked-glass panels (a blurred copy of the art under a dark tint) keep the text
// legible over any art; the card's colors only tint keylines, rules and the stats badge.

export interface FullArtAssets {
	// The card's own art (Scryfall's art_crop), used when no artwork was uploaded.
	cardArt?: DrawableImage | null;
	// Mana and tap symbols by code ('T', '2', 'WU'...); a missing one is drawn as a plain disc.
	symbols: ReadonlyMap<string, DrawableImage | null>;
	setIcon?: DrawableImage | null;
}

export interface RenderFullArtInput {
	card: DeckCardSnapshot;
	// New name / full type line; omitted keeps the card's own.
	name?: string;
	typeLine?: string;
	// The uploaded artwork; without it the card's own art is framed with `cardArtCrop`.
	art?: { image: DrawableImage; crop: ArtCrop };
	cardArtCrop?: ArtCrop;
	assets: FullArtAssets;
	canvas?: AnyCanvas;
}

export interface RenderFullArtResult {
	canvas: AnyCanvas;
	// Where the art is drawn (the whole card inside the border), e.g. for dragging it.
	artBox: Box;
	// The image the art box shows, for panning maths.
	artSize: { width: number; height: number } | null;
	warnings: string[];
}

const FONT = TITLE_FONT_FAMILY;
const NAME = { weight: 720, size: 40, minRatio: 0.7, minScaleX: 0.78, padX: 28 };
const TYPE = { weight: 600, size: 27, minRatio: 0.78, minScaleX: 0.82, padX: 26 };
const MANA = { diameter: 36, advance: 39, padRight: 16, gap: 14 };
const RULES = { maxSize: 31, minSize: 19, weight: 430, italicWeight: 430 };
const BASIC_SYMBOL = { diameter: 104, height: 124 };
const SET_ICON_HEIGHT = 30;
const BLUR_PX = 18;
const DEFAULT_CROP: ArtCrop = { x: 0, y: 0, zoom: 1 };

function font(size: number, weight: number, italic = false) {
	return `${italic ? 'italic ' : ''}${weight} ${size}px ${FONT}`;
}

function capRatio(ctx: Context2D, weight: number): number {
	ctx.font = font(100, weight);
	return ctx.measureText('H').actualBoundingBoxAscent / 100 || 0.66;
}

function accentStroke(ctx: Context2D, accent: Accent, box: Box, alpha = 1): string | CanvasGradient {
	if (accent.stops.length === 1) return withAlpha(accent.stops[0], alpha);
	const gradient = ctx.createLinearGradient(box.x, box.y, box.x + box.w, box.y + box.h);
	accent.stops.forEach((stop, index) => gradient.addColorStop(index / (accent.stops.length - 1), withAlpha(stop, alpha)));
	return gradient;
}

function roundedPath(ctx: Context2D, box: Box, radius: number) {
	ctx.beginPath();
	ctx.roundRect(box.x, box.y, box.w, box.h, radius);
}

// --- Art ---------------------------------------------------------------------------------------

function drawArt(ctx: Context2D, image: DrawableImage | null, crop: ArtCrop, accent: Accent) {
	const box = FRAME.inner;
	if (!image) {
		const gradient = ctx.createLinearGradient(0, box.y, 0, box.y + box.h);
		gradient.addColorStop(0, darken(accent.stops[0], 0.45));
		gradient.addColorStop(1, darken(accent.stops.at(-1)!, 0.88));
		ctx.fillStyle = gradient;
		ctx.fillRect(box.x, box.y, box.w, box.h);
		return;
	}
	const { sx, sy, sw, sh } = coverSourceRect(sizeOf(image), box, crop);
	ctx.imageSmoothingQuality = 'high';
	ctx.drawImage(image, sx, sy, sw, sh, box.x, box.y, box.w, box.h);
}

// One blurred copy of the art per render, shared by every glass panel.
function blurredArt(source: AnyCanvas): AnyCanvas {
	const blurred = createCanvas(source.width, source.height);
	const ctx = context(blurred);
	ctx.filter = `blur(${BLUR_PX}px)`;
	ctx.drawImage(source, 0, 0);
	ctx.filter = 'none';
	return blurred;
}

function drawVignettes(ctx: Context2D, panels: FullArtPanels) {
	const { inner } = FRAME;
	const top = ctx.createLinearGradient(0, inner.y, 0, inner.y + 230);
	top.addColorStop(0, 'rgb(0 0 0 / 0.55)');
	top.addColorStop(1, 'rgb(0 0 0 / 0)');
	ctx.fillStyle = top;
	ctx.fillRect(inner.x, inner.y, inner.w, 230);

	const from = Math.max(inner.y, panels.typePill.y - 190);
	const bottom = ctx.createLinearGradient(0, from, 0, inner.y + inner.h);
	bottom.addColorStop(0, 'rgb(0 0 0 / 0)');
	bottom.addColorStop(0.55, 'rgb(0 0 0 / 0.45)');
	bottom.addColorStop(1, 'rgb(0 0 0 / 0.7)');
	ctx.fillStyle = bottom;
	ctx.fillRect(inner.x, from, inner.w, inner.y + inner.h - from);
}

// --- Panels ------------------------------------------------------------------------------------

function drawGlass(ctx: Context2D, blurred: AnyCanvas, box: Box, radius: number) {
	ctx.save();
	roundedPath(ctx, box, radius);
	ctx.clip();
	ctx.drawImage(blurred, 0, 0);
	ctx.fillStyle = withAlpha(PANEL_TINT.color, PANEL_TINT.alpha);
	ctx.fillRect(box.x, box.y, box.w, box.h);
	// A faint sheen along the top edge, as on smoked glass.
	const sheen = ctx.createLinearGradient(0, box.y, 0, box.y + Math.min(box.h, 40));
	sheen.addColorStop(0, 'rgb(255 255 255 / 0.09)');
	sheen.addColorStop(1, 'rgb(255 255 255 / 0)');
	ctx.fillStyle = sheen;
	ctx.fillRect(box.x, box.y, box.w, Math.min(box.h, 40));
	ctx.restore();

	ctx.save();
	roundedPath(ctx, { x: box.x + 0.5, y: box.y + 0.5, w: box.w - 1, h: box.h - 1 }, radius - 0.5);
	ctx.strokeStyle = 'rgb(255 255 255 / 0.1)';
	ctx.lineWidth = 1;
	ctx.stroke();
	ctx.restore();
}

function drawKeyline(ctx: Context2D, box: Box, radius: number, accent: Accent, width: number, alpha: number) {
	const inset = width / 2 + 3;
	ctx.save();
	roundedPath(ctx, { x: box.x + inset, y: box.y + inset, w: box.w - 2 * inset, h: box.h - 2 * inset }, Math.max(0, radius - inset));
	ctx.strokeStyle = accentStroke(ctx, accent, box, alpha);
	ctx.lineWidth = width;
	ctx.stroke();
	ctx.restore();
}

// --- Symbols -----------------------------------------------------------------------------------

function drawSymbol(ctx: Context2D, assets: FullArtAssets, code: string, cx: number, cy: number, diameter: number, shadow = true) {
	const image = assets.symbols.get(code);
	ctx.save();
	if (shadow) {
		ctx.shadowColor = 'rgb(0 0 0 / 0.55)';
		ctx.shadowBlur = diameter * 0.08;
		ctx.shadowOffsetY = diameter * 0.04;
	}
	if (image) {
		ctx.drawImage(image, cx - diameter / 2, cy - diameter / 2, diameter, diameter);
	} else {
		ctx.beginPath();
		ctx.arc(cx, cy, diameter / 2, 0, Math.PI * 2);
		ctx.fillStyle = '#CAC5C0';
		ctx.fill();
		ctx.shadowColor = 'transparent';
		ctx.fillStyle = '#141414';
		ctx.font = font(diameter * 0.55, 700);
		ctx.textAlign = 'center';
		ctx.textBaseline = 'middle';
		ctx.fillText(code, cx, cy + diameter * 0.03);
	}
	ctx.restore();
}

function drawSetIcon(ctx: Context2D, icon: DrawableImage, right: number, cy: number, color: string): number {
	const size = sizeOf(icon);
	const height = SET_ICON_HEIGHT;
	const width = Math.min(52, (height * size.width) / Math.max(1, size.height));
	const scale = 2;
	const tinted = createCanvas(Math.ceil(width * scale), Math.ceil(height * scale));
	const tctx = context(tinted);
	tctx.drawImage(icon, 0, 0, tinted.width, tinted.height);
	tctx.globalCompositeOperation = 'source-in';
	tctx.fillStyle = color;
	tctx.fillRect(0, 0, tinted.width, tinted.height);
	ctx.save();
	ctx.shadowColor = 'rgb(0 0 0 / 0.6)';
	ctx.shadowBlur = 3;
	ctx.shadowOffsetY = 1;
	ctx.drawImage(tinted, right - width, cy - height / 2, width, height);
	ctx.restore();
	return width;
}

// --- Text --------------------------------------------------------------------------------------

function drawFittedText(
	ctx: Context2D,
	text: string,
	{ left, baseline, maxWidth, size, minRatio, minScaleX, weight, italic = false, color, align = 'left' }: {
		left: number;
		baseline: number;
		maxWidth: number;
		size: number;
		minRatio: number;
		minScaleX: number;
		weight: number;
		italic?: boolean;
		color: string;
		align?: 'left' | 'center';
	},
) {
	const fit = fitTitleText({
		maxWidth,
		baseSize: size,
		minSize: size * minRatio,
		minScaleX,
		measure: (candidate) => {
			ctx.font = font(candidate, weight, italic);
			return ctx.measureText(text).width;
		},
	});
	ctx.save();
	// Text that still does not fit at its smallest is cut, never drawn over its neighbors.
	ctx.beginPath();
	ctx.rect(left - 6, baseline - size * 1.3, maxWidth + 7, size * 1.8);
	ctx.clip();
	ctx.font = font(fit.size, weight, italic);
	ctx.fillStyle = color;
	ctx.textBaseline = 'alphabetic';
	ctx.textAlign = 'left';
	const x = align === 'center' ? left + (maxWidth - fit.width) / 2 : left;
	ctx.translate(x, baseline);
	ctx.scale(fit.scaleX, 1);
	ctx.fillText(text, 0, 0);
	ctx.restore();
	return { ...fit, overflow: fit.width > maxWidth + 0.5 };
}

function drawTitle(ctx: Context2D, name: string, manaCost: string | undefined, assets: FullArtAssets): boolean {
	const pill = FRAME.titlePill;
	const codes = collectSymbolCodesInOrder(manaCost);
	const cy = pill.y + pill.h / 2;
	const manaRight = pill.x + pill.w - MANA.padRight;
	codes.forEach((code, index) => {
		const cx = manaRight - (codes.length - index - 1) * MANA.advance - MANA.diameter / 2;
		drawSymbol(ctx, assets, code, cx, cy, MANA.diameter);
	});
	const manaLeft = codes.length ? manaRight - codes.length * MANA.advance + (MANA.advance - MANA.diameter) : pill.x + pill.w - NAME.padX;
	const left = pill.x + NAME.padX;
	const cap = capRatio(ctx, NAME.weight) * NAME.size;
	return drawFittedText(ctx, name, {
		left,
		baseline: cy + cap / 2,
		maxWidth: manaLeft - (codes.length ? MANA.gap : 0) - left,
		size: NAME.size,
		minRatio: NAME.minRatio,
		minScaleX: NAME.minScaleX,
		weight: NAME.weight,
		color: TEXT_COLOR,
	}).overflow;
}

// Mana costs repeat symbols ({B}{B}), so they are not deduplicated like collectSymbolCodes.
function collectSymbolCodesInOrder(manaCost: string | undefined): string[] {
	return [...(manaCost ?? '').matchAll(/\{([^{}]+)\}/g)].map((match) => match[1].replaceAll('/', ''));
}

function drawTypeLine(ctx: Context2D, typeLine: string, card: DeckCardSnapshot, assets: FullArtAssets, pill: Box): boolean {
	const cy = pill.y + pill.h / 2;
	const right = pill.x + pill.w - TYPE.padX + 6;
	const iconWidth = assets.setIcon ? drawSetIcon(ctx, assets.setIcon, right, cy, rarityColor(card.rarity)) + 14 : 0;
	const left = pill.x + TYPE.padX;
	const cap = capRatio(ctx, TYPE.weight) * TYPE.size;
	return drawFittedText(ctx, typeLine, {
		left,
		baseline: cy + cap / 2,
		maxWidth: right - iconWidth - left,
		size: TYPE.size,
		minRatio: TYPE.minRatio,
		minScaleX: TYPE.minScaleX,
		weight: TYPE.weight,
		color: TEXT_COLOR,
	}).overflow;
}

function measureRules(ctx: Context2D) {
	return (text: string, style: { size: number; italic: boolean }) => {
		ctx.font = font(style.size, style.italic ? RULES.italicWeight : RULES.weight, style.italic);
		return ctx.measureText(text).width;
	};
}

function drawLoyaltyCost(ctx: Context2D, cost: string, x: number, cy: number, size: number, accent: Accent) {
	const w = size * 2.25;
	const h = size * 1.12;
	const box = { x, y: cy - h / 2, w, h };
	const raise = cost.startsWith('+');
	ctx.save();
	roundedPath(ctx, box, h / 2);
	ctx.fillStyle = raise ? darken(accent.stops[0], 0.35) : 'rgb(255 255 255 / 0.08)';
	ctx.fill();
	ctx.strokeStyle = accentStroke(ctx, accent, box, raise ? 1 : 0.8);
	ctx.lineWidth = 1.5;
	ctx.stroke();
	ctx.font = font(size * 0.78, 720);
	ctx.textAlign = 'center';
	ctx.textBaseline = 'middle';
	ctx.fillStyle = TEXT_COLOR;
	ctx.fillText(cost, x + w / 2, cy + size * 0.04);
	ctx.restore();
}

function drawRulesLines(ctx: Context2D, layout: RulesLayout, box: Box, accent: Accent, assets: FullArtAssets) {
	const { size } = layout;
	ctx.save();
	ctx.beginPath();
	ctx.rect(box.x - 4, box.y - 6, box.w + 8, box.h + 10);
	ctx.clip();
	if (layout.flavorRule !== undefined) {
		const y = Math.round(box.y + layout.flavorRule) + 0.5;
		ctx.strokeStyle = accentStroke(ctx, accent, box, 0.55);
		ctx.lineWidth = 1;
		ctx.beginPath();
		ctx.moveTo(box.x + box.w * 0.18, y);
		ctx.lineTo(box.x + box.w * 0.82, y);
		ctx.stroke();
	}
	ctx.textBaseline = 'alphabetic';
	ctx.textAlign = 'left';
	for (const line of layout.lines) drawRulesLine(ctx, line, box, size, accent, assets);
	ctx.restore();
}

function drawRulesLine(ctx: Context2D, line: LayoutLine, box: Box, size: number, accent: Accent, assets: FullArtAssets) {
	const baseline = box.y + line.baseline;
	// Symbols sit on the x-height's middle, like the lowercase letters around them.
	const symbolY = baseline - size * 0.33;
	for (const run of line.runs) {
		const x = box.x + run.x;
		if (run.kind === 'text') {
			ctx.font = font(size, run.italic ? RULES.italicWeight : RULES.weight, run.italic);
			ctx.fillStyle = line.flavor ? MUTED_TEXT_COLOR : TEXT_COLOR;
			ctx.fillText(run.text, x, baseline);
		} else if (run.kind === 'symbol') {
			drawSymbol(ctx, assets, run.code, x + run.width / 2, symbolY, size * 0.8, false);
		} else {
			drawLoyaltyCost(ctx, run.cost, x, symbolY, size, accent);
		}
	}
}

function drawFooter(ctx: Context2D, panels: FullArtPanels, artist: string | undefined, customArt: boolean, hasRules: boolean) {
	const { footer, credits } = panels;
	if (hasRules) {
		ctx.save();
		ctx.strokeStyle = 'rgb(255 255 255 / 0.14)';
		ctx.lineWidth = 1;
		ctx.beginPath();
		ctx.moveTo(footer.x + 20, footer.y + 0.5);
		ctx.lineTo(footer.x + footer.w - 20, footer.y + 0.5);
		ctx.stroke();
		ctx.restore();
	}
	const credit = customArt ? 'Custom artwork' : artist ? `Illus. ${artist}` : undefined;
	const proxyBaseline = credit ? footer.y + 45 : footer.y + footer.h / 2 + 6;
	if (credit) {
		drawFittedText(ctx, credit, {
			left: credits.x,
			baseline: footer.y + 24,
			maxWidth: credits.w,
			size: 18,
			minRatio: 0.8,
			minScaleX: 0.8,
			weight: 460,
			italic: true,
			color: MUTED_TEXT_COLOR,
		});
	}
	drawFittedText(ctx, 'Proxy — not for sale', {
		left: credits.x,
		baseline: proxyBaseline,
		maxWidth: credits.w,
		size: 15,
		minRatio: 0.85,
		minScaleX: 0.85,
		weight: 520,
		color: MUTED_TEXT_COLOR,
	});
}

function drawBadge(ctx: Context2D, badge: StatsBadge, box: Box, accent: Accent) {
	const radius = badge.kind === 'loyalty' ? box.h / 2 : 12;
	ctx.save();
	ctx.shadowColor = 'rgb(0 0 0 / 0.5)';
	ctx.shadowBlur = 8;
	ctx.shadowOffsetY = 2;
	roundedPath(ctx, box, radius);
	const fill = ctx.createLinearGradient(box.x, box.y, box.x, box.y + box.h);
	fill.addColorStop(0, darken(accent.stops[0], 0.5));
	fill.addColorStop(1, darken(accent.stops.at(-1)!, 0.66));
	ctx.fillStyle = fill;
	ctx.fill();
	ctx.restore();
	ctx.save();
	roundedPath(ctx, { x: box.x + 1, y: box.y + 1, w: box.w - 2, h: box.h - 2 }, radius - 1);
	ctx.strokeStyle = accentStroke(ctx, accent, box);
	ctx.lineWidth = 2;
	ctx.stroke();
	ctx.restore();
	const cap = capRatio(ctx, 720) * 30;
	drawFittedText(ctx, badge.text, {
		left: box.x + 10,
		baseline: box.y + box.h / 2 + cap / 2,
		maxWidth: box.w - 20,
		size: 30,
		minRatio: 0.7,
		minScaleX: 0.8,
		weight: 720,
		color: TEXT_COLOR,
		align: 'center',
	});
}

// --- Entry point -------------------------------------------------------------------------------

export function getFullArtSymbolCodes(card: DeckCardSnapshot): string[] {
	const basic = basicLandSymbol(card);
	return collectSymbolCodes(card.mana_cost, card.oracle_text, basic ? `{${basic}}` : undefined);
}

export function renderFullArtCard(input: RenderFullArtInput): RenderFullArtResult {
	const { card, assets } = input;
	const canvas = input.canvas ?? createCanvas(FRAME.width, FRAME.height);
	if (canvas.width !== FRAME.width) canvas.width = FRAME.width;
	if (canvas.height !== FRAME.height) canvas.height = FRAME.height;
	const ctx = context(canvas);
	const warnings: string[] = [];
	const accent = getCardAccent(card);
	const artImage = input.art?.image ?? assets.cardArt ?? null;
	const crop = input.art?.crop ?? input.cardArtCrop ?? DEFAULT_CROP;

	// Rules first: their height decides where the panels go.
	const basic = basicLandSymbol(card);
	const rules = basic
		? null
		: layoutRulesText({
				oracleText: card.oracle_text ?? '',
				flavorText: card.flavor_text,
				width: FRAME.inner.w - 2 * (FRAME.titlePill.x - FRAME.inner.x) - 2 * FRAME.rulesPadX,
				maxHeight: MAX_RULES_HEIGHT,
				maxSize: RULES.maxSize,
				minSize: RULES.minSize,
				measure: measureRules(ctx),
				planeswalker: card.type_line?.includes('Planeswalker'),
			});
	if (rules) warnings.push(...rules.warnings);
	const badge = getStatsBadge(card);
	const panels = computeFullArtPanels({ rulesHeight: basic ? BASIC_SYMBOL.height : (rules?.height ?? 0), hasBadge: Boolean(badge) });

	ctx.save();
	ctx.clearRect(0, 0, canvas.width, canvas.height);
	roundedPath(ctx, { x: 0, y: 0, w: FRAME.width, h: FRAME.height }, FRAME.outerRadius);
	ctx.clip();
	ctx.fillStyle = '#000';
	ctx.fillRect(0, 0, FRAME.width, FRAME.height);

	ctx.save();
	roundedPath(ctx, FRAME.inner, FRAME.innerRadius);
	ctx.clip();
	drawArt(ctx, artImage, crop, accent);
	const blurred = blurredArt(canvas);
	drawVignettes(ctx, panels);

	drawGlass(ctx, blurred, FRAME.titlePill, FRAME.titlePill.h / 2);
	drawKeyline(ctx, FRAME.titlePill, FRAME.titlePill.h / 2, accent, 2.5, 0.95);
	drawGlass(ctx, blurred, panels.typePill, panels.typePill.h / 2);
	drawKeyline(ctx, panels.typePill, panels.typePill.h / 2, accent, 1.5, 0.6);
	drawGlass(ctx, blurred, panels.rulesPanel, FRAME.panelRadius);
	// The rules panel's accent: one bright rule along its top edge.
	ctx.save();
	ctx.fillStyle = accentStroke(ctx, accent, panels.rulesPanel, 0.9);
	ctx.fillRect(panels.rulesPanel.x + 30, panels.rulesPanel.y, panels.rulesPanel.w - 60, 2);
	ctx.restore();
	ctx.restore();

	if (drawTitle(ctx, input.name?.trim() || card.name, card.mana_cost, assets)) {
		warnings.push('The name is too long to fit, so its end is cut off.');
	}
	if (drawTypeLine(ctx, input.typeLine?.trim() || card.type_line || '', card, assets, panels.typePill)) {
		warnings.push('The type line is too long to fit, so its end is cut off.');
	}
	if (basic) {
		const box = panels.rulesBox;
		drawSymbol(ctx, assets, basic, box.x + box.w / 2, box.y + box.h / 2, BASIC_SYMBOL.diameter);
	} else if (rules && rules.lines.length > 0) {
		drawRulesLines(ctx, rules, panels.rulesBox, accent, assets);
	}
	drawFooter(ctx, panels, card.artist, Boolean(input.art), Boolean(basic) || Boolean(rules?.lines.length));
	if (badge && panels.badge) drawBadge(ctx, badge, panels.badge, accent);
	ctx.restore();

	return {
		canvas,
		artBox: { ...FRAME.inner },
		artSize: artImage ? sizeOf(artImage) : null,
		warnings,
	};
}

export async function loadFullArtFonts(): Promise<void> {
	if (typeof document === 'undefined' || !document.fonts) return;
	try {
		await Promise.all([
			document.fonts.load(font(40, NAME.weight), 'Sheoldred'),
			document.fonts.load(font(28, RULES.weight), 'Deathtouch'),
			document.fonts.load(font(28, RULES.italicWeight, true), '(Reminder)'),
		]);
	} catch {
		// The fallback serif is acceptable.
	}
}
