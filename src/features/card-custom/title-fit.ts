import type { FrameTemplate } from './frame-templates';

// Every braced symbol takes one slot in the title bar, hybrid and Phyrexian ones included.
export function countManaSymbols(manaCost: string | undefined): number {
	return manaCost?.match(/\{[^}]+\}/g)?.length ?? 0;
}

export interface TitleFitInput {
	maxWidth: number;
	baseSize: number;
	minSize: number;
	// Narrowest horizontal condense allowed once the font is at its minimum size.
	minScaleX: number;
	// Width of the text at a given font size (e.g. from CanvasRenderingContext2D.measureText).
	measure: (size: number) => number;
}

export interface TitleFit {
	size: number;
	scaleX: number;
	width: number;
}

const SIZE_STEP = 0.25;

// Like the printed cards: shrink the font first, then condense slightly as a last resort.
export function fitTitleText({ maxWidth, baseSize, minSize, minScaleX, measure }: TitleFitInput): TitleFit {
	const baseWidth = measure(baseSize);
	if (baseWidth <= maxWidth) return { size: baseSize, scaleX: 1, width: baseWidth };

	// Width grows about linearly with size: start from that estimate, then step down until it fits.
	let size = Math.max(minSize, Math.min(baseSize, (baseSize * maxWidth) / baseWidth));
	let width = measure(size);
	while (width > maxWidth && size > minSize) {
		size = Math.max(minSize, size - SIZE_STEP);
		width = measure(size);
	}
	if (width <= maxWidth) return { size, scaleX: 1, width };

	const scaleX = Math.max(minScaleX, maxWidth / width);
	return { size, scaleX, width: width * scaleX };
}

export interface NameLayout {
	left: number;
	baseline: number;
	// x where the mana cost starts (the bar's end when there is no cost).
	manaLeft: number;
	maxWidth: number;
}

// Nominal name position for a frame, in template coordinates.
export function getNameLayout(template: FrameTemplate, manaSymbols: number): NameLayout {
	const { nameBox, title } = template;
	const manaLeft = manaSymbols > 0 ? title.manaRight - manaSymbols * title.manaSymbolAdvance : nameBox.x + nameBox.w;
	return {
		left: nameBox.x,
		baseline: title.baseline,
		manaLeft,
		maxWidth: manaLeft - title.manaGap - nameBox.x,
	};
}
