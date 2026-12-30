import { describe, expect, it } from 'vitest';
import { CARD_HEIGHT, CARD_WIDTH, FRAME, MAX_RULES_HEIGHT, computeFullArtPanels } from './fullart-layout';

describe('computeFullArtPanels', () => {
	it('uses the size of Scryfall’s card images, so prints keep their size', () => {
		expect([CARD_WIDTH, CARD_HEIGHT]).toEqual([745, 1040]);
	});

	it('grows the rules panel with its text and keeps the type line just above it', () => {
		const short = computeFullArtPanels({ rulesHeight: 40, hasBadge: false });
		const tall = computeFullArtPanels({ rulesHeight: 300, hasBadge: false });

		expect(tall.rulesPanel.y).toBeLessThan(short.rulesPanel.y);
		expect(tall.rulesPanel.y + tall.rulesPanel.h).toBe(short.rulesPanel.y + short.rulesPanel.h);
		for (const panels of [short, tall]) {
			expect(panels.typePill.y + panels.typePill.h + FRAME.panelGap).toBe(panels.rulesPanel.y);
			expect(panels.rulesBox.h).toBeGreaterThanOrEqual(panels === short ? 40 : 300);
		}
	});

	it('never lets the rules panel grow past its maximum', () => {
		const huge = computeFullArtPanels({ rulesHeight: 5000, hasBadge: true });

		expect(huge.rulesBox.h).toBe(MAX_RULES_HEIGHT);
		expect(huge.typePill.y).toBeGreaterThan(FRAME.titlePill.y + FRAME.titlePill.h);
	});

	it('keeps every panel inside the black border', () => {
		const { rulesPanel, typePill, footer, badge } = computeFullArtPanels({ rulesHeight: 200, hasBadge: true });
		const inner = FRAME.inner;
		for (const box of [rulesPanel, typePill, footer, badge!, FRAME.titlePill]) {
			expect(box.x).toBeGreaterThanOrEqual(inner.x);
			expect(box.y).toBeGreaterThanOrEqual(inner.y);
			expect(box.x + box.w).toBeLessThanOrEqual(inner.x + inner.w);
			expect(box.y + box.h).toBeLessThanOrEqual(inner.y + inner.h);
		}
	});

	it('places the stats badge in the footer, right of the credits', () => {
		const { footer, badge, credits } = computeFullArtPanels({ rulesHeight: 100, hasBadge: true });

		expect(badge).not.toBeNull();
		expect(badge!.y).toBeGreaterThanOrEqual(footer.y);
		expect(badge!.y + badge!.h).toBeLessThanOrEqual(footer.y + footer.h);
		expect(credits.x + credits.w).toBeLessThan(badge!.x);
		expect(computeFullArtPanels({ rulesHeight: 100, hasBadge: false }).badge).toBeNull();
	});
});
