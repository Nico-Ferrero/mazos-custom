// Scryfall asks clients to keep requests at ~10 per second (50-100 ms between calls).
export const SCRYFALL_API_BASE_URL = 'https://api.scryfall.com';
export const SCRYFALL_REQUEST_DELAY_MS = 100;
export const SCRYFALL_USER_AGENT = 'MazosCustom/0.1';
// The build loads banner art through /cards/named, which Scryfall limits to 2 requests per second
// (going faster answers 429 for a while), so build-time lookups wait longer between calls.
export const SCRYFALL_NAMED_REQUEST_DELAY_MS = 550;
