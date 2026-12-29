import { SCRYFALL_API_BASE_URL, SCRYFALL_REQUEST_DELAY_MS, SCRYFALL_USER_AGENT } from '@/core/config';
import { createHttpClient } from './http.client';
import { createRequestSpacer } from './request-spacer';

// Scryfall rejects generic User-Agents (e.g. Node's default) with a 400.
// Browsers send their own, so the custom header is only set at build/server time:
// adding it in the browser would trigger an extra CORS preflight.
const isServer = typeof window === 'undefined';

export const scryfallApi = createHttpClient({
	baseUrl: SCRYFALL_API_BASE_URL,
	defaultHeaders: isServer ? { 'User-Agent': SCRYFALL_USER_AGENT } : undefined,
});

// One queue for every Scryfall call made from this page, so independent features
// (search, autocomplete) never add up past the rate limit.
export const spaceScryfallRequest = createRequestSpacer(SCRYFALL_REQUEST_DELAY_MS);
