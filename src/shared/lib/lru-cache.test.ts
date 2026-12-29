import { describe, expect, it } from 'vitest';
import { createLruCache } from './lru-cache';

describe('createLruCache', () => {
	it('returns a stored value on a hit and undefined on a miss', () => {
		const cache = createLruCache<string, number>(3);
		cache.set('a', 1);

		expect(cache.get('a')).toBe(1);
		expect(cache.has('a')).toBe(true);
		expect(cache.get('b')).toBeUndefined();
		expect(cache.has('b')).toBe(false);
	});

	it('evicts the least recently used entry past its capacity', () => {
		const cache = createLruCache<string, number>(2);
		cache.set('a', 1);
		cache.set('b', 2);
		cache.set('c', 3);

		expect(cache.has('a')).toBe(false);
		expect(cache.get('b')).toBe(2);
		expect(cache.get('c')).toBe(3);
		expect(cache.size).toBe(2);
	});

	it('counts a read as a use, so the read entry survives the next eviction', () => {
		const cache = createLruCache<string, number>(2);
		cache.set('a', 1);
		cache.set('b', 2);
		cache.get('a');
		cache.set('c', 3);

		expect(cache.has('a')).toBe(true);
		expect(cache.has('b')).toBe(false);
	});

	it('overwrites an existing key without growing', () => {
		const cache = createLruCache<string, number>(2);
		cache.set('a', 1);
		cache.set('a', 2);

		expect(cache.get('a')).toBe(2);
		expect(cache.size).toBe(1);
	});

	it('deletes and clears entries', () => {
		const cache = createLruCache<string, number>(2);
		cache.set('a', 1);
		cache.set('b', 2);
		cache.delete('a');
		expect(cache.has('a')).toBe(false);

		cache.clear();
		expect(cache.size).toBe(0);
	});

	it('rejects a capacity below 1', () => {
		expect(() => createLruCache(0)).toThrow(RangeError);
	});
});
