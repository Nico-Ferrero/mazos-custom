import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { Deck, DeckChanges, NewDeck } from './deck.types';

// The only module that touches IndexedDB: the rest of the app goes through these functions.
const DB_NAME = 'mazos-custom';
const DB_VERSION = 1;
const DECKS_STORE = 'decks';
const BY_UPDATED_AT = 'by-updatedAt';

interface MazosCustomDB extends DBSchema {
	decks: {
		key: string;
		value: Deck;
		indexes: { 'by-updatedAt': string };
	};
}

export function createDeckRepository(dbName = DB_NAME) {
	let dbPromise: Promise<IDBPDatabase<MazosCustomDB>> | undefined;

	// Opened lazily so importing this module during the static build never needs IndexedDB.
	function db() {
		dbPromise ??= openDB<MazosCustomDB>(dbName, DB_VERSION, {
			upgrade(database) {
				const store = database.createObjectStore(DECKS_STORE, { keyPath: 'id' });
				store.createIndex(BY_UPDATED_AT, 'updatedAt');
			},
		});
		return dbPromise;
	}

	async function createDeck({ name, cards }: NewDeck): Promise<Deck> {
		const now = new Date().toISOString();
		const deck: Deck = { id: crypto.randomUUID(), name, createdAt: now, updatedAt: now, cards };
		await (await db()).add(DECKS_STORE, deck);
		return deck;
	}

	async function getDeck(id: string): Promise<Deck | undefined> {
		return (await db()).get(DECKS_STORE, id);
	}

	async function listDecks(): Promise<Deck[]> {
		const decks = await (await db()).getAllFromIndex(DECKS_STORE, BY_UPDATED_AT);
		return decks.reverse();
	}

	async function updateDeck(id: string, changes: DeckChanges): Promise<Deck | undefined> {
		const tx = (await db()).transaction(DECKS_STORE, 'readwrite');
		const existing = await tx.store.get(id);
		if (!existing) {
			await tx.done;
			return undefined;
		}
		const updated: Deck = { ...existing, ...changes, id, updatedAt: new Date().toISOString() };
		await tx.store.put(updated);
		await tx.done;
		return updated;
	}

	// Changes only the name (and updatedAt); cards and createdAt stay as they are.
	function renameDeck(id: string, name: string): Promise<Deck | undefined> {
		return updateDeck(id, { name });
	}

	async function deleteDeck(id: string): Promise<void> {
		await (await db()).delete(DECKS_STORE, id);
	}

	function close() {
		dbPromise?.then((database) => database.close());
		dbPromise = undefined;
	}

	return { createDeck, getDeck, listDecks, updateDeck, renameDeck, deleteDeck, close };
}

export type DeckRepository = ReturnType<typeof createDeckRepository>;

export const deckRepository = createDeckRepository();
export const { createDeck, getDeck, listDecks, updateDeck, renameDeck, deleteDeck } = deckRepository;
