import { SCRYFALL_NAMED_REQUEST_DELAY_MS } from '@/core/config';
import { createRequestSpacer } from '@/core/api/request-spacer';

// Build time only: one queue shared by every PageBanner, so all pools together stay under the limit.
const spacer = createRequestSpacer(SCRYFALL_NAMED_REQUEST_DELAY_MS);

export function waitForBannerRequest(): Promise<void> {
	return spacer(new AbortController().signal);
}
