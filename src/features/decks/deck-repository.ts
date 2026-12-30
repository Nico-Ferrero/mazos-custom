import { openDB, type DBSchema, type IDBPDatabase, type IDBPTransaction } from 'idb';
import type { ScryfallCard } from '@/core/api/scryfall.types';
import { addCardToCards, toNewDeckCard } from './add-card';
import { getDeckCardKey } from './deck-images';
import type {
	Artwork,
	Deck,
	DeckCard,
	DeckCardCustomizationPatch,
	DeckCardSnapshot,
	DeckChanges,
	DeckSection,
	NewDeck,
} from './deck.types';

export type AddCardToDeckResult =
	| { status: 'added'; deck: Deck; quantity: number }
	| { status: 'not-found' }
	| { status: 'error'; error: string };

// The only module that touches IndexedDB: the rest of the app goes through these functions.
const DB_NAME = 'mazos-custom';
const DB_VERSION = 2;
const DECKS_STORE = 'decks';
const ARTWORKS_STORE = 'artworks';
const BY_UPDATED_AT = 'by-updatedAt';

interface MazosCustomDB extends DBSchema {
	decks: {
		key: string;
		value: Deck;
		indexes: { 'by-updatedAt': string };
	};
	artworks: {
		key: string;
		value: Artwork;
	};
}

type ReadWriteTx = IDBPTransaction<MazosCustomDB, ['decks', 'artworks'], 'readwrite'>;

function artworkIds(cards: DeckCard[]): Set<string> {
	return new Set(cards.flatMap((card) => (card.custom ? [card.custom.artworkId] : [])));
}

// Applies a patch to one card; `null` removes a field, an omitted field is kept.
function patchCard(card: DeckCard, patch: DeckCardCustomizationPatch): DeckCard {
	const next: DeckCard = { ...card };
	for (const field of ['customName', 'customSubtypes', 'custom', 'style', 'cardArtCrop'] as const) {
		if (!(field in patch)) continue;
		const value = patch[field];
		if (value === null || value === undefined) delete next[field];
		else Object.assign(next, { [field]: value });
	}
	return next;
}

export function createDeckRepository(dbName = DB_NAME) {
	let dbPromise: Promise<IDBPDatabase<MazosCustomDB>> | undefined;

	// Opened lazily so importing this module during the static build never needs IndexedDB.
	function db() {
		dbPromise ??= openDB<MazosCustomDB>(dbName, DB_VERSION, {
			upgrade(database, oldVersion) {
				if (oldVersion < 1) {
					const store = database.createObjectStore(DECKS_STORE, { keyPath: 'id' });
					store.createIndex(BY_UPDATED_AT, 'updatedAt');
				}
				if (oldVersion < 2) {
					database.createObjectStore(ARTWORKS_STORE, { keyPath: 'id' });
				}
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

	// Deletes the given artworks unless a card of any deck still references them.
	async function deleteOrphanedArtworks(tx: ReadWriteTx, candidates: Iterable<string>) {
		const pending = new Set(candidates);
		if (pending.size === 0) return;
		const decks = await tx.objectStore(DECKS_STORE).getAll();
		for (const deck of decks) for (const id of artworkIds(deck.cards)) pending.delete(id);
		await Promise.all([...pending].map((id) => tx.objectStore(ARTWORKS_STORE).delete(id)));
	}

	async function deleteDeck(id: string): Promise<void> {
		const tx = (await db()).transaction([DECKS_STORE, ARTWORKS_STORE], 'readwrite');
		const existing = await tx.objectStore(DECKS_STORE).get(id);
		await tx.objectStore(DECKS_STORE).delete(id);
		if (existing) await deleteOrphanedArtworks(tx, artworkIds(existing.cards));
		await tx.done;
	}

	async function saveArtwork(blob: Blob, size: Pick<Artwork, 'width' | 'height'>): Promise<string> {
		const artwork: Artwork = {
			id: crypto.randomUUID(),
			blob,
			width: size.width,
			height: size.height,
			createdAt: new Date().toISOString(),
		};
		await (await db()).add(ARTWORKS_STORE, artwork);
		return artwork.id;
	}

	async function getArtwork(id: string): Promise<Artwork | undefined> {
		return (await db()).get(ARTWORKS_STORE, id);
	}

	async function deleteArtwork(id: string): Promise<void> {
		await (await db()).delete(ARTWORKS_STORE, id);
	}

	// Patches the customization of one card (by getDeckCardKey); artworks it no longer uses are
	// deleted when no other card references them. Undefined when the deck or card does not exist.
	async function updateDeckCard(
		deckId: string,
		cardKey: string,
		patch: DeckCardCustomizationPatch,
	): Promise<Deck | undefined> {
		const tx = (await db()).transaction([DECKS_STORE, ARTWORKS_STORE], 'readwrite');
		const decks = tx.objectStore(DECKS_STORE);
		const existing = await decks.get(deckId);
		const index = existing?.cards.findIndex((card) => getDeckCardKey(card) === cardKey) ?? -1;
		if (!existing || index < 0) {
			await tx.done;
			return undefined;
		}
		const previous = existing.cards[index];
		const cards = existing.cards.with(index, patchCard(previous, patch));
		const updated: Deck = { ...existing, cards, updatedAt: new Date().toISOString() };
		await decks.put(updated);
		const previousArtwork = previous.custom?.artworkId;
		if (previousArtwork && previousArtwork !== cards[index].custom?.artworkId) {
			await deleteOrphanedArtworks(tx, [previousArtwork]);
		}
		await tx.done;
		return updated;
	}

	// Back to the original card: no custom name, subtypes, artwork or style.
	function resetDeckCard(deckId: string, cardKey: string): Promise<Deck | undefined> {
		return updateDeckCard(deckId, cardKey, {
			customName: null,
			customSubtypes: null,
			custom: null,
			style: null,
			cardArtCrop: null,
		});
	}

	// Swaps in fresh Scryfall snapshots (by printing id) without touching customizations. Not a
	// user edit, so updatedAt (and the deck list order) stays as it is.
	async function refreshCardSnapshots(
		deckId: string,
		snapshots: ReadonlyMap<string, DeckCardSnapshot>,
	): Promise<Deck | undefined> {
		const tx = (await db()).transaction(DECKS_STORE, 'readwrite');
		const existing = await tx.store.get(deckId);
		if (!existing) {
			await tx.done;
			return undefined;
		}
		const cards = existing.cards.map((card) => {
			const snapshot = snapshots.get(card.scryfallId);
			return snapshot ? { ...card, card: snapshot } : card;
		});
		const updated: Deck = { ...existing, cards };
		await tx.store.put(updated);
		await tx.done;
		return updated;
	}

	// Adds copies of a printing to a deck in one transaction (see addCardToCards for the rules).
	async function addCardToDeck(
		deckId: string,
		card: ScryfallCard,
		{ section, quantity = 1 }: { section: DeckSection; quantity?: number },
	): Promise<AddCardToDeckResult> {
		const tx = (await db()).transaction(DECKS_STORE, 'readwrite');
		const existing = await tx.store.get(deckId);
		if (!existing) {
			await tx.done;
			return { status: 'not-found' };
		}
		const result = addCardToCards(existing.cards, card, section, quantity);
		if (!result.ok) {
			await tx.done;
			return { status: 'error', error: result.error };
		}
		const updated: Deck = { ...existing, cards: result.cards, updatedAt: new Date().toISOString() };
		await tx.store.put(updated);
		await tx.done;
		return { status: 'added', deck: updated, quantity: result.quantity };
	}

	function createDeckWithCard(name: string, card: ScryfallCard, section: DeckSection): Promise<Deck> {
		return createDeck({ name, cards: [toNewDeckCard(card, section, 1)] });
	}

	function close() {
		dbPromise?.then((database) => database.close());
		dbPromise = undefined;
	}

	return {
		createDeck,
		getDeck,
		listDecks,
		updateDeck,
		renameDeck,
		deleteDeck,
		saveArtwork,
		getArtwork,
		deleteArtwork,
		updateDeckCard,
		resetDeckCard,
		refreshCardSnapshots,
		addCardToDeck,
		createDeckWithCard,
		close,
	};
}

export type DeckRepository = ReturnType<typeof createDeckRepository>;

export const deckRepository = createDeckRepository();
export const {
	createDeck,
	getDeck,
	listDecks,
	updateDeck,
	renameDeck,
	deleteDeck,
	saveArtwork,
	getArtwork,
	deleteArtwork,
	updateDeckCard,
	resetDeckCard,
	refreshCardSnapshots,
	addCardToDeck,
	createDeckWithCard,
} = deckRepository;
