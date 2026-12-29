import { afterEach, describe, expect, it, vi } from 'vitest';
import { withBase } from '@/shared/lib/paths';
import { LAST_SEARCH_STORAGE_KEY, readLastSearchHref, saveLastSearch, type LastSearchStorage } from './last-search';

function memoryStorage(initial: Record<string, string> = {}): LastSearchStorage & { data: Record<string, string> } {
	const data = { ...initial };
	return {
		data,
		getItem: (key) => data[key] ?? null,
		setItem: (key, value) => {
			data[key] = value;
		},
	};
}

const throwingStorage: LastSearchStorage = {
	getItem: () => {
		throw new Error('blocked');
	},
	setItem: () => {
		throw new Error('blocked');
	},
};

describe('saveLastSearch', () => {
	it('stores the search href', () => {
		const storage = memoryStorage();
		saveLastSearch(withBase('/search?q=goblin&page=2'), storage);
		expect(storage.data[LAST_SEARCH_STORAGE_KEY]).toBe(withBase('/search?q=goblin&page=2'));
	});

	it('ignores hrefs that are not search pages', () => {
		const storage = memoryStorage();
		saveLastSearch('https://evil.example/search', storage);
		saveLastSearch('/decks', storage);
		expect(storage.data).toEqual({});
	});

	it('survives blocked or missing storage', () => {
		expect(() => saveLastSearch(withBase('/search?q=elf'), throwingStorage)).not.toThrow();
		expect(() => saveLastSearch(withBase('/search?q=elf'), undefined)).not.toThrow();
	});
});

describe('readLastSearchHref', () => {
	it('returns the stored search', () => {
		const storage = memoryStorage({ [LAST_SEARCH_STORAGE_KEY]: withBase('/search?q=elf&set=dsk') });
		expect(readLastSearchHref(storage)).toBe(withBase('/search?q=elf&set=dsk'));
	});

	it('falls back to /search when nothing is stored', () => {
		expect(readLastSearchHref(memoryStorage())).toBe(withBase('/search'));
		expect(readLastSearchHref(undefined)).toBe(withBase('/search'));
	});

	it('falls back to /search for tampered values', () => {
		for (const value of ['//evil.example/search', 'https://evil.example', withBase('/searching'), 'javascript:alert(1)']) {
			expect(readLastSearchHref(memoryStorage({ [LAST_SEARCH_STORAGE_KEY]: value }))).toBe(withBase('/search'));
		}
	});

	it('falls back to /search when storage is blocked', () => {
		expect(readLastSearchHref(throwingStorage)).toBe(withBase('/search'));
	});
});

describe('under a project base path', () => {
	afterEach(() => {
		vi.unstubAllEnvs();
		vi.resetModules();
	});

	async function loadWithBase(base: string) {
		vi.stubEnv('BASE_URL', base);
		vi.resetModules();
		return import('./last-search');
	}

	it('stores and reads search URLs under the base', async () => {
		const { readLastSearchHref, saveLastSearch } = await loadWithBase('/mazos-custom/');
		const storage = memoryStorage();
		saveLastSearch('/mazos-custom/search?q=elf', storage);
		expect(readLastSearchHref(storage)).toBe('/mazos-custom/search?q=elf');
	});

	it('falls back to the base search page for URLs outside the base', async () => {
		const { readLastSearchHref } = await loadWithBase('/mazos-custom/');
		expect(readLastSearchHref(memoryStorage({ [LAST_SEARCH_STORAGE_KEY]: '/search?q=elf' }))).toBe('/mazos-custom/search');
	});
});
