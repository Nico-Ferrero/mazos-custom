import type { ArtCrop } from '@/features/decks/deck.types';

export const DEFAULT_CROP: ArtCrop = { x: 0, y: 0, zoom: 1 };
export const MAX_ZOOM = 4;

interface Size {
	width: number;
	height: number;
}

interface BoxSize {
	w: number;
	h: number;
}

export interface SourceRect {
	sx: number;
	sy: number;
	sw: number;
	sh: number;
}

function clamp(value: number, min: number, max: number, fallback: number): number {
	if (!Number.isFinite(value)) return fallback;
	return Math.min(max, Math.max(min, value));
}

export function clampCrop(crop: ArtCrop): ArtCrop {
	return {
		x: clamp(crop.x, -1, 1, DEFAULT_CROP.x),
		y: clamp(crop.y, -1, 1, DEFAULT_CROP.y),
		zoom: clamp(crop.zoom, 1, MAX_ZOOM, DEFAULT_CROP.zoom),
	};
}

// How many box px one image px covers.
function coverScale(image: Size, box: BoxSize, zoom: number): number {
	return Math.max(box.w / image.width, box.h / image.height) * zoom;
}

// The part of the image drawn into the box: a cover fit, zoomed, then panned by the offsets
// (-1 = the left/top edge of the image, 1 = the right/bottom edge).
export function coverSourceRect(image: Size, box: BoxSize, crop: ArtCrop): SourceRect {
	const { x, y, zoom } = clampCrop(crop);
	const scale = coverScale(image, box, zoom);
	const sw = box.w / scale;
	const sh = box.h / scale;
	const roomX = (image.width - sw) / 2;
	const roomY = (image.height - sh) / 2;
	return { sx: roomX * (1 + x), sy: roomY * (1 + y), sw, sh };
}

// The crop after dragging the art by (dx, dy) box px: the image follows the pointer.
export function panCrop(crop: ArtCrop, delta: { dx: number; dy: number }, image: Size, box: BoxSize): ArtCrop {
	const current = clampCrop(crop);
	const scale = coverScale(image, box, current.zoom);
	const roomX = (image.width - box.w / scale) / 2;
	const roomY = (image.height - box.h / scale) / 2;
	const shift = (offset: number, moved: number, room: number) =>
		room > 1e-9 ? offset - moved / scale / room : offset;
	return clampCrop({
		x: shift(current.x, delta.dx, roomX),
		y: shift(current.y, delta.dy, roomY),
		zoom: current.zoom,
	});
}
