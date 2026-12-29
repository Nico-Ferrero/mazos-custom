import { describe, expect, it } from 'vitest';
import { DECK_DENSITY_STORAGE_KEY, readDeckDensity, writeDeckDensity, type DensityStorage } from './deck-density';

function memoryStorage(initial: Record<string, string> = {}): DensityStorage & { data: Record<string, string> } {
	const data = { ...initial };
	return {
		data,
		getItem: (key) => (key in data ? data[key] : null),
		setItem: (key, value) => {
			data[key] = value;
		},
	};
}

describe('readDeckDensity', () => {
	it('defaults to comfortable when nothing is stored', () => {
		expect(readDeckDensity(memoryStorage())).toBe('comfortable');
	});

	it('defaults to comfortable when there is no storage (SSR)', () => {
		expect(readDeckDensity(undefined)).toBe('comfortable');
	});

	it('ignores an invalid stored value', () => {
		expect(readDeckDensity(memoryStorage({ [DECK_DENSITY_STORAGE_KEY]: 'tiny' }))).toBe('comfortable');
	});

	it('falls back to comfortable when the storage throws', () => {
		const throwing: DensityStorage = {
			getItem: () => {
				throw new Error('blocked');
			},
			setItem: () => {},
		};
		expect(readDeckDensity(throwing)).toBe('comfortable');
	});
});

describe('writeDeckDensity', () => {
	it('round-trips a stored density', () => {
		const storage = memoryStorage();
		writeDeckDensity('compact', storage);
		expect(storage.data[DECK_DENSITY_STORAGE_KEY]).toBe('compact');
		expect(readDeckDensity(storage)).toBe('compact');
	});

	it('does not throw when the storage refuses the write', () => {
		const throwing: DensityStorage = {
			getItem: () => null,
			setItem: () => {
				throw new Error('quota');
			},
		};
		expect(() => writeDeckDensity('compact', throwing)).not.toThrow();
		expect(() => writeDeckDensity('compact', undefined)).not.toThrow();
	});
});
