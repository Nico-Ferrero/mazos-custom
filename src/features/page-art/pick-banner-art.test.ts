import { describe, expect, it } from 'vitest';
import { pickBannerIndex } from './pick-banner-art';

function memoryStorage(initial: Record<string, string> = {}) {
	const values = new Map(Object.entries(initial));
	return {
		getItem: (key: string) => values.get(key) ?? null,
		setItem: (key: string, value: string) => void values.set(key, value),
		values,
	};
}

describe('pickBannerIndex', () => {
	it('maps the random number onto the pool', () => {
		expect(pickBannerIndex(4, 'k', () => 0)).toBe(0);
		expect(pickBannerIndex(4, 'k', () => 0.5)).toBe(2);
		expect(pickBannerIndex(4, 'k', () => 0.999)).toBe(3);
	});

	it('returns 0 for a pool of one or none', () => {
		expect(pickBannerIndex(1, 'k', () => 0.9)).toBe(0);
		expect(pickBannerIndex(0, 'k', () => 0.9)).toBe(0);
	});

	it('never repeats the art shown on the previous visit', () => {
		for (const random of [0, 0.3, 0.6, 0.99]) {
			const storage = memoryStorage({ k: '1' });
			expect(pickBannerIndex(3, 'k', () => random, storage)).not.toBe(1);
		}
	});

	it('still reaches every other entry when skipping the previous one', () => {
		const picks = [0, 0.5, 0.99].map((random) => pickBannerIndex(3, 'k', () => random, memoryStorage({ k: '0' })));
		expect(picks).toEqual([1, 2, 2]);
		expect(pickBannerIndex(3, 'k', () => 0, memoryStorage({ k: '2' }))).toBe(0);
		expect(pickBannerIndex(3, 'k', () => 0.99, memoryStorage({ k: '2' }))).toBe(1);
	});

	it('remembers the pick under the given key', () => {
		const storage = memoryStorage();
		const index = pickBannerIndex(5, 'page-art:search', () => 0.5, storage);
		expect(storage.values.get('page-art:search')).toBe(String(index));
	});

	it('ignores a stored value that is out of range or not a number', () => {
		expect(pickBannerIndex(3, 'k', () => 0, memoryStorage({ k: '7' }))).toBe(0);
		expect(pickBannerIndex(3, 'k', () => 0, memoryStorage({ k: 'nope' }))).toBe(0);
	});

	it('still picks when storage is blocked', () => {
		const blocked = {
			getItem: () => {
				throw new Error('SecurityError');
			},
			setItem: () => {
				throw new Error('SecurityError');
			},
		};
		expect(pickBannerIndex(3, 'k', () => 0.5, blocked)).toBe(1);
	});

	it('is self-contained so it can be inlined into the page as source', () => {
		const inlined = new Function(`return (${pickBannerIndex.toString()})`)() as typeof pickBannerIndex;
		expect(inlined(4, 'k', () => 0.5)).toBe(2);
	});
});
