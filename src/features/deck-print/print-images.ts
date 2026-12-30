import { spaceScryfallRequest } from '@/core/api/scryfall.client';
import { renderDeckCardImage } from '@/features/card-custom/custom-card-images';
import type { PdfImage } from './build-pdf';
import type { ImageFormat } from './print-list';
import type { ImageFailure, ImageJob } from './print-jobs';
import { runPool, withRetry } from './run-pool';

// cards.scryfall.io is a CDN without the API's rate limit; a few parallel downloads stay polite.
export const IMAGE_CONCURRENCY = 4;
const RETRY_ATTEMPTS = 3;
const RETRY_DELAY_MS = 500;

// Trust the bytes over the URL: a PNG starts with 0x89 'P' 'N' 'G'.
function sniffFormat(bytes: Uint8Array, fallback: ImageFormat): ImageFormat {
	if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'png';
	if (bytes[0] === 0xff && bytes[1] === 0xd8) return 'jpg';
	return fallback;
}

async function loadImageBytes(job: ImageJob, signal: AbortSignal): Promise<PdfImage> {
	if (job.source.kind === 'custom') {
		// Rendered at the base image's full resolution.
		const blob = await renderDeckCardImage(job.source.card, job.source.format === 'png' ? 'image/png' : 'image/jpeg');
		signal.throwIfAborted();
		const bytes = new Uint8Array(await blob.arrayBuffer());
		return { bytes, format: sniffFormat(bytes, job.source.format) };
	}
	await spaceScryfallRequest(signal);
	const response = await fetch(job.source.url, { signal });
	if (!response.ok) throw new Error(`Image request failed with ${response.status}`);
	const bytes = new Uint8Array(await response.arrayBuffer());
	return { bytes, format: sniffFormat(bytes, job.source.format) };
}

// Downloads (or renders) every image, retrying each a few times; failures are returned, not thrown.
export async function loadPrintImages(
	jobs: ImageJob[],
	{ signal, onProgress }: { signal: AbortSignal; onProgress?: (done: number, total: number) => void },
): Promise<{ images: Map<string, PdfImage>; failures: ImageFailure[] }> {
	const results = await runPool(
		jobs,
		IMAGE_CONCURRENCY,
		(job) => withRetry(() => loadImageBytes(job, signal), { attempts: RETRY_ATTEMPTS, delayMs: RETRY_DELAY_MS, signal }),
		{ signal, onSettled: onProgress },
	);
	const images = new Map<string, PdfImage>();
	const failures: ImageFailure[] = [];
	results.forEach((result, index) => {
		const job = jobs[index];
		if (result.ok) images.set(job.imageKey, result.value);
		else failures.push({ imageKey: job.imageKey, name: job.name });
	});
	return { images, failures };
}
