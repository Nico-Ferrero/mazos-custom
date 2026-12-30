import { describe, expect, it } from 'vitest';
import { CARD_HEIGHT_MM, CARD_WIDTH_MM, CARDS_PER_PAGE, getCutMarks, getSheetLayout, mmToPt, pageCount, paginate } from './print-layout';

const CARD_W_PT = (63 / 25.4) * 72;
const CARD_H_PT = (88 / 25.4) * 72;

describe('mmToPt', () => {
	it('converts millimetres to PDF points (1 in = 25.4 mm = 72 pt)', () => {
		expect(mmToPt(25.4)).toBeCloseTo(72);
		expect(mmToPt(63)).toBeCloseTo(178.583, 2);
		expect(mmToPt(88)).toBeCloseTo(249.449, 2);
	});
});

describe('getSheetLayout', () => {
	it('sizes an A4 page at 210 × 297 mm with nine 63 × 88 mm slots', () => {
		const layout = getSheetLayout('a4', 0);
		expect(CARD_WIDTH_MM).toBe(63);
		expect(CARD_HEIGHT_MM).toBe(88);
		expect(layout.pageWidth).toBeCloseTo(mmToPt(210));
		expect(layout.pageHeight).toBeCloseTo(mmToPt(297));
		expect(layout.slots).toHaveLength(CARDS_PER_PAGE);
		for (const slot of layout.slots) {
			expect(slot.width).toBeCloseTo(CARD_W_PT);
			expect(slot.height).toBeCloseTo(CARD_H_PT);
		}
	});

	it('centers the gapless A4 grid (10.5 mm side margins, 16.5 mm top and bottom)', () => {
		const { slots } = getSheetLayout('a4', 0);
		// Slot 0 is the top-left card; PDF y grows upwards from the bottom edge.
		expect(slots[0].x).toBeCloseTo(mmToPt(10.5));
		expect(slots[0].y).toBeCloseTo(mmToPt(297 - 16.5 - 88));
		expect(slots[2].x).toBeCloseTo(mmToPt(10.5 + 2 * 63));
		expect(slots[8].y).toBeCloseTo(mmToPt(16.5));
	});

	it('fills rows left to right, then top to bottom', () => {
		const { slots } = getSheetLayout('a4', 0);
		expect(slots[1].x).toBeGreaterThan(slots[0].x);
		expect(slots[1].y).toBeCloseTo(slots[0].y);
		expect(slots[3].x).toBeCloseTo(slots[0].x);
		expect(slots[3].y).toBeLessThan(slots[0].y);
	});

	it('adds the gap between cards and keeps the grid centered', () => {
		const { slots } = getSheetLayout('a4', 1);
		expect(slots[0].x).toBeCloseTo(mmToPt(10.5 - 1));
		expect(slots[1].x - slots[0].x).toBeCloseTo(mmToPt(63 + 1));
		expect(slots[0].y - slots[3].y).toBeCloseTo(mmToPt(88 + 1));
		expect(slots[8].y).toBeCloseTo(mmToPt(16.5 - 1));
	});

	it('sizes a Letter page at 8.5 × 11 in and centers the grid on it', () => {
		const layout = getSheetLayout('letter', 0);
		expect(layout.pageWidth).toBeCloseTo(612);
		expect(layout.pageHeight).toBeCloseTo(792);
		expect(layout.slots[0].x).toBeCloseTo((612 - 3 * CARD_W_PT) / 2);
		expect(layout.slots[8].y).toBeCloseTo((792 - 3 * CARD_H_PT) / 2);
	});
});

describe('getCutMarks', () => {
	it('marks every card edge in the margins only, never over the cards', () => {
		const layout = getSheetLayout('a4', 0);
		const marks = getCutMarks(layout);
		const left = layout.slots[0].x;
		const right = layout.slots[2].x + layout.slots[2].width;
		const bottom = layout.slots[8].y;
		const top = layout.slots[0].y + layout.slots[0].height;

		// Gapless: 4 vertical edges × (top + bottom) + 4 horizontal edges × (left + right).
		expect(marks).toHaveLength(16);
		for (const mark of marks) {
			const vertical = mark.x1 === mark.x2;
			if (vertical) {
				const [low, high] = [Math.min(mark.y1, mark.y2), Math.max(mark.y1, mark.y2)];
				expect(high <= bottom + 1e-6 || low >= top - 1e-6).toBe(true);
			} else {
				const [low, high] = [Math.min(mark.x1, mark.x2), Math.max(mark.x1, mark.x2)];
				expect(high <= left + 1e-6 || low >= right - 1e-6).toBe(true);
			}
		}
	});

	it('marks both edges of every card when there is a gap', () => {
		const marks = getCutMarks(getSheetLayout('a4', 1));
		// 6 vertical edges × 2 + 6 horizontal edges × 2.
		expect(marks).toHaveLength(24);
	});

	it('keeps marks inside the page', () => {
		const layout = getSheetLayout('letter', 0);
		for (const mark of getCutMarks(layout)) {
			for (const x of [mark.x1, mark.x2]) {
				expect(x).toBeGreaterThanOrEqual(0);
				expect(x).toBeLessThanOrEqual(layout.pageWidth);
			}
			for (const y of [mark.y1, mark.y2]) {
				expect(y).toBeGreaterThanOrEqual(0);
				expect(y).toBeLessThanOrEqual(layout.pageHeight);
			}
		}
	});
});

describe('pageCount and paginate', () => {
	it('fits nine cards per page', () => {
		expect(pageCount(0)).toBe(0);
		expect(pageCount(1)).toBe(1);
		expect(pageCount(9)).toBe(1);
		expect(pageCount(10)).toBe(2);
		expect(pageCount(100)).toBe(12);
	});

	it('splits items into pages of nine', () => {
		const pages = paginate(Array.from({ length: 19 }, (_, index) => index));
		expect(pages.map((page) => page.length)).toEqual([9, 9, 1]);
		expect(pages[1][0]).toBe(9);
	});
});
