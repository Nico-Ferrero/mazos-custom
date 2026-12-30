import type { DeckCardSnapshot } from '@/features/decks/deck.types';

export interface Box {
	x: number;
	y: number;
	w: number;
	h: number;
}

// Geometry of one card frame in Scryfall's PNG coordinate space (745x1040; digital renders are
// 744 wide with the same geometry). Scale by `templateScale` for other image sizes.
export interface FrameTemplate {
	id: string;
	frame: string;
	layout: string;
	width: number;
	height: number;
	// The art window, inside its thin black border.
	artBox: Box;
	// Interior of the title bar, between its dark outlines.
	titleBar: Box;
	// Where the name may sit: from the first letter to the right edge of the mana cost.
	nameBox: Box;
	title: {
		// y of the name's baseline and height of its capitals.
		baseline: number;
		capHeight: number;
		// Right edge of the mana cost and the distance between symbols (each ~34 px + gap).
		manaRight: number;
		manaSymbolAdvance: number;
		// Space kept between the end of the name and the first mana symbol.
		manaGap: number;
		// Used when the printed name's color cannot be sampled.
		color: string;
	};
	// Interior of the type line bar, between its dark outlines.
	typeBar: Box;
	typeLine: {
		// x where the type starts, y of its baseline and height of its capitals.
		left: number;
		baseline: number;
		capHeight: number;
		// Space kept between the end of the type and the set symbol.
		symbolGap: number;
	};
}

// Calibrated by pixel analysis of 2015-frame PNGs (Counterspell DSC, Sol Ring FRC, Arcane Signet,
// Dark Ritual, Swords to Plowshares TRC, Llanowar Elves FDC, Lightning Helix MKM, Solemn Simulacrum,
// Baleful Strix, Command Tower, FDN cards with 3 and 4 mana symbols). Scans of older printings
// (e.g. DMU, MH2) are up to ~4 px off, which frame-analysis.ts detects at render time.
const FRAME_2015_NORMAL: FrameTemplate = {
	id: '2015-normal',
	frame: '2015',
	layout: 'normal',
	width: 745,
	height: 1040,
	artBox: { x: 58, y: 118, w: 627, h: 459 },
	titleBar: { x: 51, y: 52, w: 646, h: 52 },
	nameBox: { x: 64, y: 57, w: 627, h: 47 },
	title: {
		baseline: 93,
		capHeight: 29,
		manaRight: 691,
		manaSymbolAdvance: 38.7,
		manaGap: 10,
		color: '#141414',
	},
	// Same PNGs plus Island MDD and Aegis Turtle FDN: the set symbol starts anywhere from x 623
	// (MH2) to 652 (FRC), so it is detected per image.
	typeBar: { x: 54, y: 592, w: 640, h: 46 },
	typeLine: { left: 64, baseline: 624, capHeight: 24, symbolGap: 8 },
};

const TEMPLATES: readonly FrameTemplate[] = [FRAME_2015_NORMAL];

export function getFrameTemplate(frame: string | undefined, layout: string | undefined): FrameTemplate | undefined {
	return TEMPLATES.find((template) => template.frame === frame && template.layout === layout);
}

export type CustomizationSupport = { supported: true; template: FrameTemplate } | { supported: false; reason: string };

// Card types whose "normal" layout still uses a different frame.
const UNSUPPORTED_TYPES = ['Planeswalker', 'Battle'];

export function getCustomizationSupport(
	card: Pick<DeckCardSnapshot, 'frame' | 'layout'> & { type_line?: string },
): CustomizationSupport {
	const type = UNSUPPORTED_TYPES.find((name) => card.type_line?.includes(name));
	if (type) return { supported: false, reason: `${type} cards are not supported yet.` };
	if (card.layout !== 'normal') {
		return { supported: false, reason: `Cards with the ${card.layout ?? 'unknown'} layout are not supported yet.` };
	}
	const template = getFrameTemplate(card.frame, card.layout);
	if (!template) return { supported: false, reason: `The ${card.frame ?? 'unknown'} frame is not supported yet.` };
	return { supported: true, template };
}

// Factor from template coordinates to the pixels of an image `imageHeight` tall. By height:
// Scryfall PNGs are all 1040 tall, while their width varies between 744 and 745 without the
// frame moving, so scaling by width would shift the right side by a pixel.
export function templateScale(template: FrameTemplate, imageHeight: number): number {
	return imageHeight / template.height;
}

export function scaleBox(box: Box, scale: number): Box {
	return { x: box.x * scale, y: box.y * scale, w: box.w * scale, h: box.h * scale };
}
