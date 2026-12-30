import { describe, expect, it, vi } from 'vitest';
import { HttpError, type HttpClient } from '@/core/api/http.client';
import type {
	ScryfallCard,
	ScryfallCardIdentifier,
	ScryfallCollection,
	ScryfallImageUris,
} from '@/core/api/scryfall.types';
import type { ParsedDeckEntry } from './parse-deck-list';
import { COLLECTION_BATCH_SIZE, resolveCards, toDeckCardSnapshot } from './resolve-cards';

function imageUris(normal: string): ScryfallImageUris {
	return { small: '', normal, large: '', png: '', art_crop: '', border_crop: '' };
}

function card(name: string, overrides: Partial<ScryfallCard> = {}): ScryfallCard {
	return {
		id: `id-${name}`,
		oracle_id: `oracle-${name}`,
		name,
		frame: '2015',
		layout: 'normal',
		image_uris: imageUris(`https://img/${name}.jpg`),
		set: 'cmm',
		collector_number: '1',
		...overrides,
	};
}

const kefka = card('Kefka, Court Mage // Kefka, Ruler of Ruin', {
	layout: 'transform',
	image_uris: undefined,
	card_faces: [
		{ name: 'Kefka, Court Mage', image_uris: imageUris('https://img/front.jpg'), oracle_text: 'long text' },
		{ name: 'Kefka, Ruler of Ruin', image_uris: imageUris('https://img/back.jpg') },
	],
});

function entry(name: string, overrides: Partial<ParsedDeckEntry> = {}): ParsedDeckEntry {
	return { name, quantity: 1, section: 'main', ...overrides };
}

type PostBody = { identifiers: ScryfallCardIdentifier[] };

// Answers each request with the cards from `catalog` that match, like Scryfall does.
function fakeApi(catalog: ScryfallCard[]) {
	const post = vi.fn(async (_path: string, body: PostBody, _options?: { signal?: AbortSignal }) => {
		const data: ScryfallCard[] = [];
		const notFound: ScryfallCardIdentifier[] = [];
		for (const identifier of body.identifiers) {
			const match = catalog.find((candidate) => {
				if ('collector_number' in identifier) {
					return candidate.set === identifier.set && candidate.collector_number === identifier.collector_number;
				}
				if (!('name' in identifier)) return false;
				const names = [candidate.name, ...candidate.name.split(' // ')].map((n) => n.toLowerCase());
				const nameMatches = names.includes(identifier.name.toLowerCase());
				return 'set' in identifier ? nameMatches && candidate.set === identifier.set : nameMatches;
			});
			if (match) data.push(match);
			else notFound.push(identifier);
		}
		const response: ScryfallCollection = { object: 'list', data, not_found: notFound };
		return response;
	});
	return { api: { post } as unknown as HttpClient, post };
}

const noWait = vi.fn(async (_signal: AbortSignal) => undefined);

describe('resolveCards', () => {
	it('posts name identifiers to /cards/collection and maps cards back to entries', async () => {
		const { api, post } = fakeApi([card('Sol Ring'), kefka]);
		const controller = new AbortController();

		const result = await resolveCards(
			[entry('Kefka, Court Mage', { section: 'commander' }), entry('sol ring', { quantity: 2 })],
			{ api, space: noWait, signal: controller.signal },
		);

		expect(post).toHaveBeenCalledWith(
			'/cards/collection',
			{ identifiers: [{ name: 'Kefka, Court Mage' }, { name: 'sol ring' }] },
			{ signal: controller.signal },
		);
		expect(result.notFound).toEqual([]);
		expect(result.resolved).toEqual([
			{
				scryfallId: kefka.id,
				oracleId: kefka.oracle_id,
				name: kefka.name,
				quantity: 1,
				section: 'commander',
				card: toDeckCardSnapshot(kefka),
			},
			{
				scryfallId: 'id-Sol Ring',
				oracleId: 'oracle-Sol Ring',
				name: 'Sol Ring',
				quantity: 2,
				section: 'main',
				card: toDeckCardSnapshot(card('Sol Ring')),
			},
		]);
	});

	it('splits unique names into batches of 75, spacing every request and reporting progress', async () => {
		const names = Array.from({ length: 160 }, (_, index) => `Card ${index}`);
		const { api, post } = fakeApi(names.map((name) => card(name)));
		const space = vi.fn(async (_signal: AbortSignal) => undefined);
		const onProgress = vi.fn();

		const result = await resolveCards(
			[...names.map((name) => entry(name)), entry('Card 0', { section: 'sideboard' })],
			{ api, space, onProgress },
		);

		expect(COLLECTION_BATCH_SIZE).toBe(75);
		expect(post.mock.calls.map(([, body]) => body.identifiers.length)).toEqual([75, 75, 10]);
		expect(space).toHaveBeenCalledTimes(3);
		expect(onProgress.mock.calls).toEqual([
			[{ completed: 0, total: 3 }],
			[{ completed: 1, total: 3 }],
			[{ completed: 2, total: 3 }],
			[{ completed: 3, total: 3 }],
		]);
		expect(result.resolved).toHaveLength(161);
	});

	it('returns names Scryfall could not find', async () => {
		const { api } = fakeApi([card('Sol Ring')]);

		const result = await resolveCards([entry('Sol Ring'), entry('Not A Card'), entry('not a card', { section: 'sideboard' })], {
			api,
			space: noWait,
		});

		expect(result.resolved.map((deckCard) => deckCard.name)).toEqual(['Sol Ring']);
		expect(result.notFound).toEqual(['Not A Card']);
	});

	it('uses set and collector number hints as identifiers', async () => {
		const printing = card('Sol Ring', { id: 'c21-sol', set: 'c21', collector_number: '263' });
		const { api, post } = fakeApi([printing, card('Counterspell', { set: 'mh2' })]);

		const result = await resolveCards(
			[
				entry('Sol Ring', { setHint: { set: 'c21', collectorNumber: '263' } }),
				entry('Counterspell', { setHint: { set: 'mh2' } }),
			],
			{ api, space: noWait },
		);

		expect(post.mock.calls[0][1].identifiers).toEqual([
			{ set: 'c21', collector_number: '263' },
			{ name: 'Counterspell', set: 'mh2' },
		]);
		expect(result.resolved.map((deckCard) => deckCard.scryfallId)).toEqual(['c21-sol', 'id-Counterspell']);
	});

	it('sends nothing for an empty list', async () => {
		const { api, post } = fakeApi([]);

		await expect(resolveCards([], { api, space: noWait })).resolves.toEqual({ resolved: [], notFound: [] });
		expect(post).not.toHaveBeenCalled();
	});

	it('rethrows request errors', async () => {
		const api = {
			post: vi.fn(async () => {
				throw new HttpError(500, null, 'u');
			}),
		} as unknown as HttpClient;

		await expect(resolveCards([entry('Sol Ring')], { api, space: noWait })).rejects.toBeInstanceOf(HttpError);
	});

	it('stops when the spacer rejects because of an abort', async () => {
		const { api, post } = fakeApi([card('Sol Ring')]);
		const controller = new AbortController();
		controller.abort(new Error('stop'));
		const space = vi.fn(async (signal: AbortSignal) => {
			throw signal.reason;
		});

		await expect(resolveCards([entry('Sol Ring')], { api, space, signal: controller.signal })).rejects.toThrow('stop');
		expect(post).not.toHaveBeenCalled();
	});
});

describe('toDeckCardSnapshot', () => {
	it('keeps only the fields the deck needs', () => {
		const snapshot = toDeckCardSnapshot({
			...kefka,
			type_line: 'Legendary Creature',
			mana_cost: '{U}{B}{R}',
			artist: 'Someone',
			set_name: 'not stored',
			released_at: '2020-01-01',
			scryfall_uri: 'not stored',
		});

		expect(snapshot).toEqual({
			name: kefka.name,
			layout: 'transform',
			frame: '2015',
			type_line: 'Legendary Creature',
			mana_cost: '{U}{B}{R}',
			set: 'cmm',
			collector_number: '1',
			artist: 'Someone',
			card_faces: [
				{ name: 'Kefka, Court Mage', image_uris: imageUris('https://img/front.jpg'), oracle_text: 'long text' },
				{ name: 'Kefka, Ruler of Ruin', image_uris: imageUris('https://img/back.jpg') },
			],
		});
	});

	it('keeps the rules, stats, colors and printing details the card styles need', () => {
		const snapshot = toDeckCardSnapshot(
			card('Sheoldred, the Apocalypse', {
				type_line: 'Legendary Creature — Phyrexian Praetor',
				oracle_text: 'Deathtouch',
				flavor_text: 'Flavor.',
				power: '4',
				toughness: '5',
				colors: ['B'],
				color_identity: ['B'],
				rarity: 'mythic',
				full_art: false,
				border_color: 'black',
				frame_effects: ['legendary'],
			}),
		);

		expect(snapshot).toMatchObject({
			oracle_text: 'Deathtouch',
			flavor_text: 'Flavor.',
			power: '4',
			toughness: '5',
			colors: ['B'],
			color_identity: ['B'],
			rarity: 'mythic',
			full_art: false,
			border_color: 'black',
			frame_effects: ['legendary'],
		});
	});

	it('keeps loyalty and defense, and each face’s rules', () => {
		const walker = toDeckCardSnapshot(card('Teferi, Hero of Dominaria', { oracle_text: '+1: Draw a card.', loyalty: '4' }));
		const faces = toDeckCardSnapshot(
			card('A // B', {
				layout: 'transform',
				card_faces: [
					{ name: 'A', oracle_text: 'Front.', power: '1', toughness: '2', colors: ['R'] },
					{ name: 'B', oracle_text: 'Back.', defense: '5', flavor_text: 'F.', loyalty: '3' },
				],
			}),
		);

		expect(walker).toMatchObject({ loyalty: '4' });
		expect(faces.card_faces).toEqual([
			{ name: 'A', oracle_text: 'Front.', power: '1', toughness: '2', colors: ['R'] },
			{ name: 'B', oracle_text: 'Back.', defense: '5', flavor_text: 'F.', loyalty: '3' },
		]);
	});

	it('stores empty rules text for a single-faced card without any, so it is not fetched again', () => {
		expect(toDeckCardSnapshot(card('Vanilla')).oracle_text).toBe('');
		expect(toDeckCardSnapshot(kefka).oracle_text).toBeUndefined();
	});
});
