import type { ParsedDeckList } from './parse-deck-list';

export interface DeckListSummary {
	totalCards: number;
	// Distinct card names across every section.
	uniqueCards: number;
	commanders: string[];
	errorCount: number;
	skippedCount: number;
}

export function summarizeDeckList({ entries, errors, skipped }: ParsedDeckList): DeckListSummary {
	return {
		totalCards: entries.reduce((sum, entry) => sum + entry.quantity, 0),
		uniqueCards: new Set(entries.map((entry) => entry.name.toLowerCase())).size,
		commanders: entries.filter((entry) => entry.section === 'commander').map((entry) => entry.name),
		errorCount: errors.length,
		skippedCount: skipped.reduce((sum, entry) => sum + entry.quantity, 0),
	};
}
