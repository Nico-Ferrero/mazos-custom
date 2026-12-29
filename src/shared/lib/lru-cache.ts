export interface LruCache<K, V> {
	readonly size: number;
	get(key: K): V | undefined;
	has(key: K): boolean;
	set(key: K, value: V): void;
	delete(key: K): void;
	clear(): void;
}

// Bounded in-memory cache: a Map keeps insertion order, so the first key is the least recently used.
export function createLruCache<K, V>(capacity: number): LruCache<K, V> {
	if (!Number.isInteger(capacity) || capacity < 1) {
		throw new RangeError(`LRU cache capacity must be a positive integer, got ${capacity}`);
	}
	const entries = new Map<K, V>();

	return {
		get size() {
			return entries.size;
		},
		get(key) {
			if (!entries.has(key)) return undefined;
			const value = entries.get(key) as V;
			entries.delete(key);
			entries.set(key, value);
			return value;
		},
		has(key) {
			return entries.has(key);
		},
		set(key, value) {
			entries.delete(key);
			entries.set(key, value);
			if (entries.size > capacity) {
				const oldest = entries.keys().next();
				if (!oldest.done) entries.delete(oldest.value);
			}
		},
		delete(key) {
			entries.delete(key);
		},
		clear() {
			entries.clear();
		},
	};
}
