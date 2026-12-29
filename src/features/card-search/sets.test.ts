import { describe, expect, it, vi } from 'vitest';
import type { HttpClient } from '@/core/api/http.client';
import type { ScryfallList, ScryfallSet } from '@/core/api/scryfall.types';
import {
	SETS_CACHE_TTL_MS,
	SETS_STORAGE_KEY,
	createSetsLoader,
	filterSets,
	findSet,
	readCachedSets,
	sortSets,
	type SetsStorage,
} from './sets';

function set(code: string, name: string, released_at?: string, overrides: Partial<ScryfallSet> = {}): ScryfallSet {
	return {
		code,
		name,
		set_type: 'expansion',
		released_at,
		icon_svg_uri: `https://svgs.scryfall.io/sets/${code}.svg`,
		card_count: 100,
		digital: false,
		...overrides,
	};
}

const DSK = set('dsk', 'Duskmourn: House of Horror', '2024-09-27');
const BLB = set('blb', 'Bloomburrow', '2024-08-02');
const LEA = set('lea', 'Limited Edition Alpha', '1993-08-05');
const AJMP = set('ajmp', 'Jumpstart Arena Exclusives', '2020-07-17', { digital: true, set_type: 'alchemy' });

function memoryStorage(initial: Record<string, string> = {}): SetsStorage & { data: Record<string, string> } {
	const data = { ...initial };
	return {
		data,
		getItem: (key) => data[key] ?? null,
		setItem: (key, value) => {
			data[key] = value;
		},
	};
}

// The API answers with full Set objects; extra fields must not end up in the cache.
function setsResponse(sets: ScryfallSet[]): ScryfallList<ScryfallSet & { uri: string }> {
	return { object: 'list', has_more: false, data: sets.map((item) => ({ ...item, uri: `https://api/${item.code}` })) };
}

function fakeApi(get: () => Promise<unknown>) {
	return { get: vi.fn(get) } as unknown as HttpClient & { get: ReturnType<typeof vi.fn> };
}

const NOW = Date.parse('2026-12-29T12:00:00Z');

describe('sortSets', () => {
	it('puts the newest sets first and keeps digital ones', () => {
		expect(sortSets([LEA, DSK, AJMP, BLB]).map((item) => item.code)).toEqual(['dsk', 'blb', 'ajmp', 'lea']);
	});

	it('sorts sets without a date last, then by name', () => {
		const undated = set('zzz', 'Undated', undefined);
		expect(sortSets([undated, LEA]).map((item) => item.code)).toEqual(['lea', 'zzz']);
	});
});

describe('createSetsLoader', () => {
	it('fetches /sets once and serves later calls from memory', async () => {
		const api = fakeApi(async () => setsResponse([LEA, DSK]));
		const storage = memoryStorage();
		const load = createSetsLoader({ api, storage, now: () => NOW });

		const first = await load();
		const second = await load();

		expect(api.get).toHaveBeenCalledTimes(1);
		expect(api.get).toHaveBeenCalledWith('/sets');
		expect(first.map((item) => item.code)).toEqual(['dsk', 'lea']);
		expect(second).toBe(first);
	});

	it('stores only the needed fields with a timestamp', async () => {
		const storage = memoryStorage();
		const load = createSetsLoader({ api: fakeApi(async () => setsResponse([DSK])), storage, now: () => NOW });

		await load();

		const stored = JSON.parse(storage.data[SETS_STORAGE_KEY]);
		expect(stored.savedAt).toBe(NOW);
		expect(stored.sets).toEqual([DSK]);
	});

	it('reads fresh sets from storage without a request', async () => {
		const api = fakeApi(async () => setsResponse([]));
		const storage = memoryStorage({ [SETS_STORAGE_KEY]: JSON.stringify({ savedAt: NOW - 1000, sets: [BLB, DSK] }) });
		const load = createSetsLoader({ api, storage, now: () => NOW });

		expect((await load()).map((item) => item.code)).toEqual(['dsk', 'blb']);
		expect(api.get).not.toHaveBeenCalled();
	});

	it('refetches when the stored sets are older than the TTL', async () => {
		const api = fakeApi(async () => setsResponse([DSK]));
		const storage = memoryStorage({
			[SETS_STORAGE_KEY]: JSON.stringify({ savedAt: NOW - SETS_CACHE_TTL_MS - 1, sets: [LEA] }),
		});
		const load = createSetsLoader({ api, storage, now: () => NOW });

		expect((await load()).map((item) => item.code)).toEqual(['dsk']);
		expect(api.get).toHaveBeenCalledTimes(1);
	});

	it('ignores corrupt storage', async () => {
		const api = fakeApi(async () => setsResponse([DSK]));
		const storage = memoryStorage({ [SETS_STORAGE_KEY]: '{not json' });
		const load = createSetsLoader({ api, storage, now: () => NOW });

		expect((await load()).map((item) => item.code)).toEqual(['dsk']);
	});

	it('survives blocked storage', async () => {
		const blocked: SetsStorage = {
			getItem: () => {
				throw new Error('blocked');
			},
			setItem: () => {
				throw new Error('blocked');
			},
		};
		const load = createSetsLoader({ api: fakeApi(async () => setsResponse([DSK])), storage: blocked, now: () => NOW });

		expect((await load()).map((item) => item.code)).toEqual(['dsk']);
	});

	it('forgets a failed request so the next call retries', async () => {
		let calls = 0;
		const api = fakeApi(async () => {
			calls += 1;
			if (calls === 1) throw new Error('offline');
			return setsResponse([DSK]);
		});
		const load = createSetsLoader({ api, storage: memoryStorage(), now: () => NOW });

		await expect(load()).rejects.toThrow('offline');
		expect((await load()).map((item) => item.code)).toEqual(['dsk']);
		expect(api.get).toHaveBeenCalledTimes(2);
	});

	it('waits for the request spacer before fetching', async () => {
		const order: string[] = [];
		const api = fakeApi(async () => {
			order.push('get');
			return setsResponse([DSK]);
		});
		const space = vi.fn(async () => {
			order.push('space');
		});
		const load = createSetsLoader({ api, storage: memoryStorage(), now: () => NOW, space });

		await load();

		expect(order).toEqual(['space', 'get']);
	});
});

describe('filterSets', () => {
	const sets = sortSets([DSK, BLB, LEA, AJMP]);

	it('returns every set, up to the limit, for a blank query', () => {
		expect(filterSets(sets, '  ', 2)).toEqual({ items: [DSK, BLB], total: 4 });
	});

	it('matches names ignoring case and accents', () => {
		expect(filterSets(sets, 'bloom').items).toEqual([BLB]);
		expect(filterSets(sets, 'DÚSKMOURN').items).toEqual([DSK]);
	});

	it('matches set codes', () => {
		expect(filterSets(sets, 'lea').items).toEqual([LEA]);
	});

	it('puts an exact code match first', () => {
		const leaf = set('lfx', 'Leaflea Chronicles', '2025-01-01');
		const result = filterSets(sortSets([...sets, leaf]), 'lea');
		expect(result.items.map((item) => item.code)).toEqual(['lea', 'lfx']);
	});

	it('reports how many sets matched beyond the limit', () => {
		const many = Array.from({ length: 150 }, (_, index) => set(`s${index}`, `Set ${index}`, '2020-01-01'));
		const result = filterSets(many, 'set', 100);
		expect(result.items).toHaveLength(100);
		expect(result.total).toBe(150);
	});
});

describe('findSet', () => {
	it('finds a set by code', () => {
		expect(findSet([DSK, BLB], 'blb')).toBe(BLB);
		expect(findSet([DSK, BLB], 'xyz')).toBeUndefined();
		expect(findSet([DSK, BLB], null)).toBeUndefined();
	});
});

describe('readCachedSets', () => {
	it('returns fresh stored sets sorted', () => {
		const storage = memoryStorage({ [SETS_STORAGE_KEY]: JSON.stringify({ savedAt: NOW, sets: [LEA, DSK] }) });
		expect(readCachedSets(storage, NOW)?.map((item) => item.code)).toEqual(['dsk', 'lea']);
	});

	it('returns null when missing, stale or unavailable', () => {
		const stale = memoryStorage({
			[SETS_STORAGE_KEY]: JSON.stringify({ savedAt: NOW - SETS_CACHE_TTL_MS - 1, sets: [DSK] }),
		});
		expect(readCachedSets(memoryStorage(), NOW)).toBeNull();
		expect(readCachedSets(stale, NOW)).toBeNull();
		expect(readCachedSets(undefined, NOW)).toBeNull();
	});
});
