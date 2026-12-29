export type QueryParams = Record<string, string | number | boolean | undefined>;

export interface RequestOptions {
	query?: QueryParams;
	headers?: HeadersInit;
	signal?: AbortSignal;
}

export interface HttpClientConfig {
	baseUrl: string;
	fetchFn?: typeof fetch;
	defaultHeaders?: HeadersInit;
}

type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export class HttpError extends Error {
	constructor(
		readonly status: number,
		readonly body: unknown,
		readonly url: string,
	) {
		super(`HTTP ${status} on ${url}`);
		this.name = 'HttpError';
	}
}

function buildUrl(baseUrl: string, path: string, query?: QueryParams): string {
	const url = new URL(path, baseUrl);
	for (const [key, value] of Object.entries(query ?? {})) {
		if (value !== undefined) url.searchParams.set(key, String(value));
	}
	return url.toString();
}

async function parseBody(response: Response): Promise<unknown> {
	if (response.status === 204) return undefined;
	const text = await response.text();
	if (!text) return undefined;
	const isJson = response.headers.get('Content-Type')?.includes('application/json');
	return isJson ? JSON.parse(text) : text;
}

export function createHttpClient({ baseUrl, fetchFn = fetch, defaultHeaders }: HttpClientConfig) {
	async function request<T>(
		method: HttpMethod,
		path: string,
		body?: unknown,
		options: RequestOptions = {},
	): Promise<T> {
		const headers = new Headers(defaultHeaders);
		headers.set('Accept', 'application/json');
		if (body !== undefined) headers.set('Content-Type', 'application/json');
		new Headers(options.headers).forEach((value, key) => headers.set(key, value));

		const url = buildUrl(baseUrl, path, options.query);
		const response = await fetchFn(url, {
			method,
			headers,
			body: body === undefined ? undefined : JSON.stringify(body),
			signal: options.signal,
		});

		const data = await parseBody(response);
		if (!response.ok) throw new HttpError(response.status, data, url);
		return data as T;
	}

	return {
		get: <T>(path: string, options?: RequestOptions) => request<T>('GET', path, undefined, options),
		post: <T>(path: string, body?: unknown, options?: RequestOptions) =>
			request<T>('POST', path, body, options),
		put: <T>(path: string, body?: unknown, options?: RequestOptions) =>
			request<T>('PUT', path, body, options),
		patch: <T>(path: string, body?: unknown, options?: RequestOptions) =>
			request<T>('PATCH', path, body, options),
		delete: <T>(path: string, options?: RequestOptions) =>
			request<T>('DELETE', path, undefined, options),
	};
}

export type HttpClient = ReturnType<typeof createHttpClient>;
