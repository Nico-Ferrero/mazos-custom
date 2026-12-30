import type { Box } from '../frame-templates';

// Geometry of the Full art frame, in px of a 745x1040 card (Scryfall's PNG size, so a print is
// sized exactly like an original card image).

export const CARD_WIDTH = 745;
export const CARD_HEIGHT = 1040;

const BORDER = 34; // ~2.9 mm of black border all around, safe to trim.
const INSET = 14; // Between the border and the panels.
const PANEL_X = BORDER + INSET;
const PANEL_W = CARD_WIDTH - 2 * PANEL_X;
const PANEL_BOTTOM = CARD_HEIGHT - BORDER - INSET;
const FOOTER_H = 56;
const RULES_PAD_TOP = 20;
const RULES_PAD_BOTTOM = 14;
const RULES_PAD_X = 26;
const TYPE_PILL_H = 52;
const PANEL_GAP = 10;
const BADGE = { w: 118, h: 46, right: 14 };

export const MAX_RULES_HEIGHT = 330;

export const FRAME = {
	width: CARD_WIDTH,
	height: CARD_HEIGHT,
	border: BORDER,
	outerRadius: 36,
	innerRadius: 18,
	inner: { x: BORDER, y: BORDER, w: CARD_WIDTH - 2 * BORDER, h: CARD_HEIGHT - 2 * BORDER } satisfies Box,
	titlePill: { x: PANEL_X, y: PANEL_X, w: PANEL_W, h: 66 } satisfies Box,
	rulesPadX: RULES_PAD_X,
	panelGap: PANEL_GAP,
	panelRadius: 20,
} as const;

export interface FullArtPanels {
	typePill: Box;
	rulesPanel: Box;
	// Where the rules text block goes, inside the rules panel.
	rulesBox: Box;
	footer: Box;
	credits: Box;
	badge: Box | null;
}

export function computeFullArtPanels({ rulesHeight, hasBadge }: { rulesHeight: number; hasBadge: boolean }): FullArtPanels {
	const rulesH = Math.min(MAX_RULES_HEIGHT, Math.max(0, Math.ceil(rulesHeight)));
	const rulesPanelH = FOOTER_H + (rulesH > 0 ? RULES_PAD_TOP + rulesH + RULES_PAD_BOTTOM : 0);
	const rulesPanel: Box = { x: PANEL_X, y: PANEL_BOTTOM - rulesPanelH, w: PANEL_W, h: rulesPanelH };
	const typePill: Box = { x: PANEL_X, y: rulesPanel.y - PANEL_GAP - TYPE_PILL_H, w: PANEL_W, h: TYPE_PILL_H };
	const footer: Box = { x: PANEL_X, y: PANEL_BOTTOM - FOOTER_H, w: PANEL_W, h: FOOTER_H };
	const badge: Box | null = hasBadge
		? {
				x: PANEL_X + PANEL_W - BADGE.right - BADGE.w,
				y: footer.y + (FOOTER_H - BADGE.h) / 2,
				w: BADGE.w,
				h: BADGE.h,
			}
		: null;
	const creditsX = PANEL_X + RULES_PAD_X;
	const creditsRight = badge ? badge.x - 16 : PANEL_X + PANEL_W - RULES_PAD_X;
	return {
		typePill,
		rulesPanel,
		rulesBox: { x: creditsX, y: rulesPanel.y + RULES_PAD_TOP, w: PANEL_W - 2 * RULES_PAD_X, h: rulesH },
		footer,
		credits: { x: creditsX, y: footer.y, w: creditsRight - creditsX, h: FOOTER_H },
		badge,
	};
}
