import { describe, expect, it, vi } from 'vitest';
import { createHttpClient, HttpError } from './http.client';

const BASE_URL = 'https://api.example.com';

function jsonResponse(body: unknown, status = 200): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: { 'Content-Type': 'application/json' },
	});
}

function setup(response: Response = jsonResponse({ ok: true })) {
	const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(response);
	const client = createHttpClient({ baseUrl: BASE_URL, fetchFn });
	const lastCall = () => {
		const [url, init] = fetchFn.mock.calls.at(-1)!;
		return { url: String(url), init: init! };
	};
	return { client, fetchFn, lastCall };
}

describe('createHttpClient', () => {
	it('GET joins base URL and path and parses JSON', async () => {
		const { client, lastCall } = setup(jsonResponse({ name: 'Lightning Bolt' }));

		const result = await client.get<{ name: string }>('/cards/named');

		expect(result).toEqual({ name: 'Lightning Bolt' });
		expect(lastCall().url).toBe(`${BASE_URL}/cards/named`);
		expect(lastCall().init.method).toBe('GET');
		expect(new Headers(lastCall().init.headers).get('Accept')).toBe('application/json');
	});

	it('GET serializes query params and skips undefined values', async () => {
		const { client, lastCall } = setup();

		await client.get('/cards/search', { query: { q: 'c:red t:goblin', page: 2, unique: undefined } });

		const url = new URL(lastCall().url);
		expect(url.searchParams.get('q')).toBe('c:red t:goblin');
		expect(url.searchParams.get('page')).toBe('2');
		expect(url.searchParams.has('unique')).toBe(false);
	});

	it.each(['post', 'put', 'patch'] as const)('%s sends a JSON body', async (method) => {
		const { client, lastCall } = setup();
		const body = { identifiers: [{ name: 'Sol Ring' }] };

		await client[method]('/cards/collection', body);

		expect(lastCall().init.method).toBe(method.toUpperCase());
		expect(lastCall().init.body).toBe(JSON.stringify(body));
		expect(new Headers(lastCall().init.headers).get('Content-Type')).toBe('application/json');
	});

	it('delete sends a DELETE request without body', async () => {
		const { client, lastCall } = setup();

		await client.delete('/decks/1');

		expect(lastCall().init.method).toBe('DELETE');
		expect(lastCall().init.body).toBeUndefined();
	});

	it('returns undefined on 204 No Content', async () => {
		const { client } = setup(new Response(null, { status: 204 }));

		await expect(client.delete('/decks/1')).resolves.toBeUndefined();
	});

	it('throws HttpError with status and parsed body on non-2xx responses', async () => {
		const errorBody = { object: 'error', status: 404, details: 'No card found' };
		const { client } = setup(jsonResponse(errorBody, 404));

		const error = await client.get('/cards/named').catch((e: unknown) => e);

		expect(error).toBeInstanceOf(HttpError);
		expect(error).toMatchObject({ status: 404, body: errorBody });
	});

	it('forwards custom headers and abort signal', async () => {
		const { client, lastCall } = setup();
		const controller = new AbortController();

		await client.get('/sets', { headers: { 'X-Test': '1' }, signal: controller.signal });

		expect(new Headers(lastCall().init.headers).get('X-Test')).toBe('1');
		expect(lastCall().init.signal).toBe(controller.signal);
	});
});
