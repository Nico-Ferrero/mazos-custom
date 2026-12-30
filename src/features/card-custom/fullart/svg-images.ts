import { scryfallApi, spaceScryfallRequest } from '@/core/api/scryfall.client';
import type { ScryfallSet } from '@/core/api/scryfall.types';
import { getSymbolUrl } from '@/features/card-details/card-symbols';
import { findSet, readCachedSets } from '@/features/card-search/sets';

// Scryfall's symbol SVGs only carry a viewBox; drawn on a canvas they would get the browser's
// default 300x150 box. They are fetched (CORS-enabled), given an explicit size and decoded from
// a same-origin blob URL, so the canvas stays exportable.

const RASTER_HEIGHT = 256;

export function sizeSvg(svg: string, height: number): string {
	const open = /<svg\b[^>]*>/i.exec(svg);
	if (!open) return svg;
	let tag = open[0].replace(/\s(width|height)="[^"]*"/gi, '');
	const viewBox = /viewBox="([^"]+)"/i.exec(tag)?.[1].trim().split(/[\s,]+/).map(Number);
	const ratio = viewBox && viewBox.length === 4 && viewBox[3] > 0 ? viewBox[2] / viewBox[3] : 1;
	const width = Math.round(height * ratio);
	tag = tag.replace(/^<svg/i, `<svg width="${width}" height="${height}"`);
	return svg.slice(0, open.index) + tag + svg.slice(open.index + open[0].length);
}

export function setIconUrl(code: string): string {
	return `https://svgs.scryfall.io/sets/${encodeURIComponent(code)}.svg`;
}

function decode(url: string): Promise<HTMLImageElement> {
	return new Promise((resolve, reject) => {
		const image = new Image();
		image.onload = () => resolve(image);
		image.onerror = () => reject(new Error('Could not decode the symbol.'));
		image.src = url;
	});
}

const svgCache = new Map<string, Promise<HTMLImageElement | null>>();

// Resolves to null (and is retried next time) when the symbol cannot be loaded.
export function loadSvgImage(url: string): Promise<HTMLImageElement | null> {
	let pending = svgCache.get(url);
	if (!pending) {
		pending = (async () => {
			const response = await fetch(url);
			if (!response.ok) throw new Error(`Symbol request failed with ${response.status}`);
			const svg = sizeSvg(await response.text(), RASTER_HEIGHT);
			return decode(URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' })));
		})().catch(() => {
			svgCache.delete(url);
			return null;
		});
		svgCache.set(url, pending);
	}
	return pending;
}

export function loadManaSymbol(code: string) {
	return loadSvgImage(getSymbolUrl(code));
}

const setIconUrls = new Map<string, Promise<string>>();

// The set's own icon URL (promo and token sets share their parent's icon), from the cached set
// list when this tab has it, else from /sets/:code.
function resolveSetIconUrl(code: string): Promise<string> {
	let pending = setIconUrls.get(code);
	if (!pending) {
		pending = (async () => {
			const cached = findSet(readCachedSets() ?? [], code);
			if (cached) return cached.icon_svg_uri;
			try {
				await spaceScryfallRequest(new AbortController().signal);
				const set = await scryfallApi.get<ScryfallSet>(`/sets/${encodeURIComponent(code)}`);
				return set.icon_svg_uri;
			} catch {
				return setIconUrl(code);
			}
		})();
		setIconUrls.set(code, pending);
	}
	return pending;
}

export async function loadSetIcon(code: string | undefined): Promise<HTMLImageElement | null> {
	if (!code) return null;
	return loadSvgImage(await resolveSetIconUrl(code));
}
