import { canvasToBlob } from './render-card';
import { fitWithin, MAX_ARTWORK_SIDE } from './customization';

export interface PreparedArtwork {
	blob: Blob;
	width: number;
	height: number;
}

// Decodes an uploaded image and downscales it when its longest side is over MAX_ARTWORK_SIDE,
// so huge photos do not bloat IndexedDB. Images that already fit are stored untouched.
export async function prepareArtwork(file: Blob): Promise<PreparedArtwork> {
	let bitmap: ImageBitmap;
	try {
		bitmap = await createImageBitmap(file);
	} catch {
		throw new Error('This image could not be read. Try a JPEG, PNG or WebP file.');
	}
	try {
		const fit = fitWithin(bitmap.width, bitmap.height, MAX_ARTWORK_SIDE);
		if (!fit.scaled) return { blob: file, width: bitmap.width, height: bitmap.height };
		const canvas = document.createElement('canvas');
		canvas.width = fit.width;
		canvas.height = fit.height;
		const ctx = canvas.getContext('2d');
		if (!ctx) throw new Error('Canvas 2D is not available.');
		ctx.imageSmoothingQuality = 'high';
		ctx.drawImage(bitmap, 0, 0, fit.width, fit.height);
		const type = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
		const blob = await canvasToBlob(canvas, type, 0.92);
		return { blob, width: fit.width, height: fit.height };
	} finally {
		bitmap.close();
	}
}
