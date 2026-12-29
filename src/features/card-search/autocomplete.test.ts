import { describe, expect, it, vi } from 'vitest';
import { HttpError, type HttpClient } from '@/core/api/http.client';
import type { ScryfallCatalog } from '@/core/api/scryfall.types';
import {
	MAX_SUGGESTIONS,
	fetchAutocomplete,
	getAutocompleteKey,
	splitMatch,
	toExactNameQuery,
} from './autocomplete';

function catalog(data: string[]): ScryfallCatalog {
	return { object: 'catalog', total_values: data.length, data };
}

type GetOptions = { query?: Record<string, unknown>; signal?: AbortSignal };

function fakeApi(get: (path: string, options?: GetOptions) => Promise<unknown>) {
	return { get: vi.fn(get) } as unknown as HttpClient;
}

describe('getAutocompleteKey', () => {
	it('trims, collapses whitespace and ignores case', () => {
		expect(getAutocompleteKey('  Lightning   BOLT ')).toBe('lightning bolt');
	});

	it('returns null for text Scryfall cannot complete', () => {
		expect(getAutocompleteKey('l')).toBeNull();
		expect(getAutocompleteKey('   ')).toBeNull();
		expect(getAutocompleteKey('t:goblin')).toBeNull();
		expect(getAutocompleteKey('"lightning')).toBeNull();
		expect(getAutocompleteKey('mv<=2')).toBeNull();
	});
});

describe('fetchAutocomplete', () => {
	it('requests /cards/autocomplete with the normalized text', async () => {
		const api = fakeApi(async () => catalog(['Lightning Bolt', 'Lightning Helix']));
		const controller = new AbortController();

		const names = await fetchAutocomplete(api, '  ligh  ', controller.signal);

		expect(api.get).toHaveBeenCalledWith('/cards/autocomplete', { query: { q: 'ligh' }, signal: controller.signal });
		expect(names).toEqual(['Lightning Bolt', 'Lightning Helix']);
	});

	it(`keeps at most ${MAX_SUGGESTIONS} names`, async () => {
		const many = Array.from({ length: 20 }, (_, index) => `Card ${index}`);
		const api = fakeApi(async () => catalog(many));

		const names = await fetchAutocomplete(api, 'card');

		expect(names).toEqual(many.slice(0, MAX_SUGGESTIONS));
	});

	it('skips the request for short or operator text', async () => {
		const api = fakeApi(async () => catalog(['x']));

		expect(await fetchAutocomplete(api, 'l')).toEqual([]);
		expect(await fetchAutocomplete(api, 'c:red')).toEqual([]);
		expect(api.get).not.toHaveBeenCalled();
	});

	it('answers an empty list when Scryfall fails', async () => {
		const api = fakeApi(async () => {
			throw new HttpError(500, null, '/cards/autocomplete');
		});

		expect(await fetchAutocomplete(api, 'ligh')).toEqual([]);
	});

	it('answers an empty list on a malformed response', async () => {
		const api = fakeApi(async () => ({ object: 'error' }));

		expect(await fetchAutocomplete(api, 'ligh')).toEqual([]);
	});

	it('rethrows an abort so callers can ignore stale requests', async () => {
		const controller = new AbortController();
		controller.abort();
		const api = fakeApi(async () => {
			throw new DOMException('Aborted', 'AbortError');
		});

		await expect(fetchAutocomplete(api, 'ligh', controller.signal)).rejects.toThrow('Aborted');
	});
});

describe('splitMatch', () => {
	it('splits out the first case-insensitive match', () => {
		expect(splitMatch('Lightning Bolt', 'light')).toEqual({ before: '', match: 'Light', after: 'ning Bolt' });
	});

	it('finds a match inside the name', () => {
		expect(splitMatch('Chain Lightning', 'light')).toEqual({ before: 'Chain ', match: 'Light', after: 'ning' });
	});

	it('ignores accents and extra whitespace in the typed text', () => {
		expect(splitMatch('Lim-Dûl the Necromancer', '  lim-dul ')).toEqual({
			before: '',
			match: 'Lim-Dûl',
			after: ' the Necromancer',
		});
	});

	it('returns the whole name as unmatched when nothing matches', () => {
		expect(splitMatch('Sol Ring', 'bolt')).toEqual({ before: 'Sol Ring', match: '', after: '' });
		expect(splitMatch('Sol Ring', '  ')).toEqual({ before: 'Sol Ring', match: '', after: '' });
	});
});

describe('toExactNameQuery', () => {
	it('wraps a name for an exact Scryfall match', () => {
		expect(toExactNameQuery('Lightning Bolt')).toBe('!"Lightning Bolt"');
	});

	it('drops quotes that would break the phrase', () => {
		expect(toExactNameQuery('Kongming, "Sleeping Dragon"')).toBe('!"Kongming, Sleeping Dragon"');
	});
});
