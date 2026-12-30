import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { buildPrintPdf } from './build-pdf';
import { mmToPt } from './print-layout';

// 1×1 transparent PNG.
const PNG = Uint8Array.from(
	atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='),
	(c) => c.charCodeAt(0),
);

describe('buildPrintPdf', () => {
	it('writes one page per nine cards at the chosen paper size', async () => {
		const cards = Array.from({ length: 10 }, (_, index) => ({ name: `Card ${index}`, imageKey: 'same' }));
		const bytes = await buildPrintPdf({
			cards,
			images: new Map([['same', { bytes: PNG, format: 'png' as const }]]),
			paper: 'a4',
			gapMm: 0,
			cutMarks: true,
		});
		const pdf = await PDFDocument.load(bytes);
		expect(pdf.getPageCount()).toBe(2);
		const { width, height } = pdf.getPage(0).getSize();
		expect(width).toBeCloseTo(mmToPt(210), 1);
		expect(height).toBeCloseTo(mmToPt(297), 1);
	});

	it('draws a labelled placeholder for cards whose image is missing', async () => {
		const bytes = await buildPrintPdf({
			cards: [{ name: 'Lost Card', imageKey: 'missing' }],
			images: new Map(),
			paper: 'letter',
			gapMm: 1,
			cutMarks: false,
		});
		const pdf = await PDFDocument.load(bytes);
		expect(pdf.getPageCount()).toBe(1);
		expect(pdf.getPage(0).getSize()).toEqual({ width: 612, height: 792 });
	});
});
