import type { PrintItem, PrintSource } from './print-list';

export interface ImageJob {
	imageKey: string;
	name: string;
	source: Exclude<PrintSource, { kind: 'missing' }>;
}

export interface ImageFailure {
	imageKey: string;
	name: string;
}

// The distinct images a print list needs, in first-use order.
export function getImageJobs(items: PrintItem[]): { jobs: ImageJob[]; missing: ImageFailure[] } {
	const seen = new Set<string>();
	const jobs: ImageJob[] = [];
	const missing: ImageFailure[] = [];
	for (const item of items) {
		if (seen.has(item.imageKey)) continue;
		seen.add(item.imageKey);
		if (item.source.kind === 'missing') missing.push({ imageKey: item.imageKey, name: item.name });
		else jobs.push({ imageKey: item.imageKey, name: item.name, source: item.source });
	}
	return { jobs, missing };
}

// "My Deck: v2!" → "My Deck v2.pdf"; never empty, never a path.
export function getPdfFileName(deckName: string): string {
	const safe = deckName
		.normalize('NFKC')
		.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ')
		.replace(/\s+/g, ' ')
		.replace(/^[\s.]+|[\s.]+$/g, '')
		.slice(0, 100);
	return `${safe || 'deck'}.pdf`;
}
