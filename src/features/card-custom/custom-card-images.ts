import { getArtwork } from '@/features/decks/deck-repository';
import type { DeckCard } from '@/features/decks/deck.types';
import { getBaseImageUrl, getCustomizationKey } from './customization';
import { getFullArtSupport, getOriginalStyleSupport, resolveCardStyle } from './card-styles';
import { loadFullArtAssets } from './fullart/fullart-assets';
import { renderFullArtCard } from './fullart/render-fullart';
import { canvasToBlob, loadImage, loadTitleFont, renderCustomCardBlob } from './render-card';
import { getCustomTypeLine } from './type-line';

// In-memory cache of rendered custom cards as object URLs, shared by every view showing them.
// Rendered on demand (nothing is stored); an URL is revoked shortly after its last user goes away.

interface Entry {
	promise: Promise<string>;
	users: number;
	url?: string;
	revokeTimer?: ReturnType<typeof setTimeout>;
}

const REVOKE_DELAY_MS = 5_000;
const entries = new Map<string, Entry>();

async function loadArtworkBitmap(card: DeckCard): Promise<ImageBitmap | undefined> {
	const artwork = card.custom ? await getArtwork(card.custom.artworkId) : undefined;
	return artwork ? createImageBitmap(artwork.blob) : undefined;
}

function customTypeLine(card: DeckCard): string | undefined {
	return card.customSubtypes === undefined ? undefined : getCustomTypeLine(card.card.type_line, card.customSubtypes);
}

async function renderOriginal(card: DeckCard, type: string): Promise<Blob> {
	const support = getOriginalStyleSupport(card.card);
	if (!support.supported) throw new Error(support.reason);
	const baseUrl = getBaseImageUrl(card.card);
	if (!baseUrl) throw new Error('This card has no image to customize.');
	const [baseImage, artImage] = await Promise.all([loadImage(baseUrl), loadArtworkBitmap(card), loadTitleFont()]);
	try {
		return await renderCustomCardBlob(
			{
				baseImage,
				template: support.template,
				manaCost: card.card.mana_cost,
				name: card.customName,
				typeLine: customTypeLine(card),
				art: artImage && card.custom ? { image: artImage, crop: card.custom.crop } : undefined,
			},
			type,
			0.92,
		);
	} finally {
		artImage?.close();
	}
}

async function renderFullArt(card: DeckCard, type: string): Promise<Blob> {
	const [artImage, assets] = await Promise.all([
		loadArtworkBitmap(card),
		loadFullArtAssets(card.card, { cardArt: !card.custom }),
	]);
	try {
		const { canvas } = renderFullArtCard({
			card: card.card,
			name: card.customName,
			typeLine: customTypeLine(card),
			art: artImage && card.custom ? { image: artImage, crop: card.custom.crop } : undefined,
			cardArtCrop: card.cardArtCrop,
			assets,
		});
		return await canvasToBlob(canvas, type, 0.92);
	} finally {
		artImage?.close();
	}
}

function getFullArtReason(card: DeckCard): string {
	const support = getFullArtSupport(card.card);
	return support.supported ? '' : support.reason;
}

// Renders a deck card in its style (see resolveCardStyle) at full resolution.
export async function renderDeckCardImage(card: DeckCard, type = 'image/webp'): Promise<Blob> {
	const style = resolveCardStyle(card);
	if (style === 'original') return renderOriginal(card, type);
	if (style === 'fullart') return renderFullArt(card, type);
	throw new Error(getFullArtSupport(card.card).supported ? 'This card cannot be customized.' : getFullArtReason(card));
}

// Starts (or reuses) the render of a customized card; pair every call with releaseCustomCardImage.
export function acquireCustomCardImage(card: DeckCard): { key: string; url: Promise<string> } | null {
	const key = getCustomizationKey(card);
	if (!key) return null;
	let entry = entries.get(key);
	if (!entry) {
		const created: Entry = {
			users: 0,
			promise: renderDeckCardImage(card).then((blob) => {
				created.url = URL.createObjectURL(blob);
				return created.url;
			}),
		};
		// A failed render is not cached, so the next view retries.
		created.promise.catch(() => entries.get(key) === created && entries.delete(key));
		entries.set(key, created);
		entry = created;
	}
	clearTimeout(entry.revokeTimer);
	entry.users += 1;
	return { key, url: entry.promise };
}

export function releaseCustomCardImage(key: string) {
	const entry = entries.get(key);
	if (!entry) return;
	entry.users -= 1;
	if (entry.users > 0) return;
	entry.revokeTimer = setTimeout(() => {
		if (entry.users > 0) return;
		entries.delete(key);
		if (entry.url) URL.revokeObjectURL(entry.url);
	}, REVOKE_DELAY_MS);
}
