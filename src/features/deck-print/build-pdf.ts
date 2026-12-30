import { PDFDocument, StandardFonts, rgb, type PDFImage } from 'pdf-lib';
import type { ImageFormat } from './print-list';
import { getCutMarks, getSheetLayout, paginate, type PaperSize, type Rect } from './print-layout';

export interface PdfCard {
	name: string;
	imageKey: string;
}

export interface PdfImage {
	bytes: Uint8Array;
	format: ImageFormat;
}

export interface BuildPdfInput {
	cards: PdfCard[];
	// By image key; a card whose key is missing here gets a labelled placeholder.
	images: ReadonlyMap<string, PdfImage>;
	paper: PaperSize;
	gapMm: number;
	cutMarks: boolean;
	title?: string;
}

const CUT_MARK_THICKNESS = 0.5;
const CUT_MARK_COLOR = rgb(0.35, 0.35, 0.35);
const PLACEHOLDER_BORDER = rgb(0.6, 0.6, 0.6);

// Keeps the placeholder text inside the standard font's character set (WinAnsi).
function toWinAnsi(text: string): string {
	return text.normalize('NFKD').replace(/[^\x20-\x7e]/g, '');
}

// The finished PDF: nine cards per page at exactly 63 × 88 mm, with optional cut marks.
export async function buildPrintPdf(input: BuildPdfInput): Promise<Uint8Array> {
	const pdf = await PDFDocument.create();
	if (input.title) pdf.setTitle(input.title);
	pdf.setCreator('Mazos Custom');
	const font = await pdf.embedFont(StandardFonts.Helvetica);
	const layout = getSheetLayout(input.paper, input.gapMm);
	const marks = input.cutMarks ? getCutMarks(layout) : [];

	// Each distinct image is embedded once and drawn wherever it repeats.
	const embedded = new Map<string, PDFImage>();
	async function embed(key: string): Promise<PDFImage | undefined> {
		const cached = embedded.get(key);
		if (cached) return cached;
		const image = input.images.get(key);
		if (!image) return undefined;
		const result = image.format === 'png' ? await pdf.embedPng(image.bytes) : await pdf.embedJpg(image.bytes);
		embedded.set(key, result);
		return result;
	}

	for (const cards of paginate(input.cards)) {
		const page = pdf.addPage([layout.pageWidth, layout.pageHeight]);
		for (const [index, card] of cards.entries()) {
			const slot: Rect = layout.slots[index];
			const image = await embed(card.imageKey);
			if (image) {
				page.drawImage(image, slot);
			} else {
				page.drawRectangle({ ...slot, borderColor: PLACEHOLDER_BORDER, borderWidth: 1 });
				page.drawText(toWinAnsi(card.name) || 'Missing image', {
					x: slot.x + 8,
					y: slot.y + slot.height - 20,
					size: 10,
					font,
					maxWidth: slot.width - 16,
					lineHeight: 12,
				});
			}
		}
		for (const mark of marks) {
			page.drawLine({
				start: { x: mark.x1, y: mark.y1 },
				end: { x: mark.x2, y: mark.y2 },
				thickness: CUT_MARK_THICKNESS,
				color: CUT_MARK_COLOR,
			});
		}
	}
	return pdf.save();
}
