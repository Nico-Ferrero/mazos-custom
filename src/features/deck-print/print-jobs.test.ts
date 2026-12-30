import { describe, expect, it } from 'vitest';
import type { PrintItem } from './print-list';
import { getImageJobs, getPdfFileName } from './print-jobs';

const image = (url: string) => ({ kind: 'image', url, format: 'jpg' }) as const;

describe('getImageJobs', () => {
	it('lists each distinct image once, in first-use order, and reports missing ones', () => {
		const items: PrintItem[] = [
			{ name: 'Island', imageKey: 'island', source: image('https://img/island.jpg') },
			{ name: 'Bolt', imageKey: 'bolt', source: image('https://img/bolt.jpg') },
			{ name: 'Island', imageKey: 'island', source: image('https://img/island.jpg') },
			{ name: 'Blank', imageKey: 'blank', source: { kind: 'missing' } },
		];
		const { jobs, missing } = getImageJobs(items);
		expect(jobs.map((job) => job.imageKey)).toEqual(['island', 'bolt']);
		expect(missing).toEqual([{ imageKey: 'blank', name: 'Blank' }]);
	});
});

describe('getPdfFileName', () => {
	it('keeps a readable deck name and adds the extension', () => {
		expect(getPdfFileName('Witherbloom')).toBe('Witherbloom.pdf');
		expect(getPdfFileName('Ñoño deck')).toBe('Ñoño deck.pdf');
	});

	it('removes characters that are not allowed in file names', () => {
		expect(getPdfFileName('My Deck: v2/<best>?')).toBe('My Deck v2 best.pdf');
		expect(getPdfFileName('..\\secret')).toBe('secret.pdf');
	});

	it('falls back to "deck" for an empty name', () => {
		expect(getPdfFileName('  ...  ')).toBe('deck.pdf');
	});
});
