// Sheet geometry for printing proxies: nine standard-size cards (3 × 3) per page, centered.
// Everything is in PDF points (1/72 in), with the origin at the bottom-left of the page.

export const CARD_WIDTH_MM = 63;
export const CARD_HEIGHT_MM = 88;
export const GRID_COLUMNS = 3;
export const GRID_ROWS = 3;
export const CARDS_PER_PAGE = GRID_COLUMNS * GRID_ROWS;
// How far cut marks reach out from the grid into the margins, at most.
export const CUT_MARK_LENGTH_MM = 5;

export type PaperSize = 'a4' | 'letter';

export const PAPER_SIZES_MM: Record<PaperSize, { width: number; height: number; label: string }> = {
	a4: { width: 210, height: 297, label: 'A4 (210 × 297 mm)' },
	letter: { width: 215.9, height: 279.4, label: 'Letter (8.5 × 11 in)' },
};

const POINTS_PER_INCH = 72;
const MM_PER_INCH = 25.4;

export function mmToPt(mm: number): number {
	return (mm / MM_PER_INCH) * POINTS_PER_INCH;
}

export interface Rect {
	x: number;
	y: number;
	width: number;
	height: number;
}

export interface SheetLayout {
	pageWidth: number;
	pageHeight: number;
	// Card slots in reading order: left to right, then top to bottom.
	slots: Rect[];
}

export interface Segment {
	x1: number;
	y1: number;
	x2: number;
	y2: number;
}

export function getSheetLayout(paper: PaperSize, gapMm: number): SheetLayout {
	const size = PAPER_SIZES_MM[paper];
	const pageWidth = mmToPt(size.width);
	const pageHeight = mmToPt(size.height);
	const cardWidth = mmToPt(CARD_WIDTH_MM);
	const cardHeight = mmToPt(CARD_HEIGHT_MM);
	const gap = mmToPt(gapMm);
	const gridWidth = GRID_COLUMNS * cardWidth + (GRID_COLUMNS - 1) * gap;
	const gridHeight = GRID_ROWS * cardHeight + (GRID_ROWS - 1) * gap;
	const left = (pageWidth - gridWidth) / 2;
	const top = (pageHeight + gridHeight) / 2;

	const slots: Rect[] = [];
	for (let row = 0; row < GRID_ROWS; row += 1) {
		for (let column = 0; column < GRID_COLUMNS; column += 1) {
			slots.push({
				x: left + column * (cardWidth + gap),
				y: top - (row + 1) * cardHeight - row * gap,
				width: cardWidth,
				height: cardHeight,
			});
		}
	}
	return { pageWidth, pageHeight, slots };
}

// Distinct values, so a shared edge between touching cards gets one mark.
function uniqueSorted(values: number[]): number[] {
	const sorted = [...values].sort((a, b) => a - b);
	return sorted.filter((value, index) => index === 0 || Math.abs(value - sorted[index - 1]) > 1e-6);
}

// Short lines continuing every card edge into the page margins; none crosses a card.
export function getCutMarks(layout: SheetLayout, lengthMm = CUT_MARK_LENGTH_MM): Segment[] {
	const { slots, pageWidth, pageHeight } = layout;
	const xs = uniqueSorted(slots.flatMap((slot) => [slot.x, slot.x + slot.width]));
	const ys = uniqueSorted(slots.flatMap((slot) => [slot.y, slot.y + slot.height]));
	const gridLeft = xs[0];
	const gridRight = xs[xs.length - 1];
	const gridBottom = ys[0];
	const gridTop = ys[ys.length - 1];
	const length = mmToPt(lengthMm);

	const marks: Segment[] = [];
	for (const x of xs) {
		marks.push({ x1: x, y1: gridTop, x2: x, y2: Math.min(pageHeight, gridTop + length) });
		marks.push({ x1: x, y1: gridBottom, x2: x, y2: Math.max(0, gridBottom - length) });
	}
	for (const y of ys) {
		marks.push({ x1: gridLeft, y1: y, x2: Math.max(0, gridLeft - length), y2: y });
		marks.push({ x1: gridRight, y1: y, x2: Math.min(pageWidth, gridRight + length), y2: y });
	}
	return marks;
}

export function pageCount(cardCount: number): number {
	return Math.ceil(cardCount / CARDS_PER_PAGE);
}

export function paginate<T>(items: T[]): T[][] {
	const pages: T[][] = [];
	for (let start = 0; start < items.length; start += CARDS_PER_PAGE) pages.push(items.slice(start, start + CARDS_PER_PAGE));
	return pages;
}
