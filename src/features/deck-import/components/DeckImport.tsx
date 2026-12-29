import { CircleAlertIcon, TriangleAlertIcon } from 'lucide-react';
import { Alert, AlertAction, AlertDescription, AlertTitle } from '@/shared/ui/alert';
import { Button } from '@/shared/ui/button';
import { Field, FieldDescription, FieldGroup, FieldLabel } from '@/shared/ui/field';
import { Input } from '@/shared/ui/input';
import { Spinner } from '@/shared/ui/spinner';
import { Textarea } from '@/shared/ui/textarea';
import type { DeckListSummary } from '../deck-list-summary';
import type { DeckListError } from '../parse-deck-list';
import { useDeckImport, type DeckImportState, type MissingCard } from '../use-deck-import';

const PLACEHOLDER = `1 Kefka, Court Mage

1 Sol Ring
1 Counterspell (MH2) 267
2 Island`;

function plural(count: number, word: string): string {
	return `${count} ${word}${count === 1 ? '' : 's'}`;
}

function progressLabel(state: DeckImportState): string | null {
	switch (state.status) {
		case 'resolving': {
			// Name the batch in flight: "Resolving 1 of 2 batches" while the first request runs.
			const { completed, total } = state.progress;
			return `Resolving ${Math.min(completed + 1, total)} of ${total} ${total === 1 ? 'batch' : 'batches'}`;
		}
		case 'suggesting':
			return 'Looking for similar names';
		case 'saving':
			return 'Saving deck';
		default:
			return null;
	}
}

export function DeckImport() {
	const { deckName, setDeckName, text, setText, parsed, summary, state, isWorking, submit, importAnyway, applySuggestion } =
		useDeckImport();
	const progress = progressLabel(state);
	const canSubmit = parsed.entries.length > 0 && !isWorking;

	return (
		<form
			className="flex flex-col gap-6"
			onSubmit={(event) => {
				event.preventDefault();
				if (canSubmit) void submit();
			}}
		>
			<FieldGroup>
				<Field>
					<FieldLabel htmlFor="deck-name">Deck name</FieldLabel>
					<Input
						id="deck-name"
						name="name"
						value={deckName}
						onChange={(event) => setDeckName(event.target.value)}
						disabled={isWorking}
						autoComplete="off"
					/>
				</Field>
				<Field>
					<FieldLabel htmlFor="deck-list">Deck list</FieldLabel>
					<Textarea
						id="deck-list"
						name="list"
						value={text}
						onChange={(event) => setText(event.target.value)}
						placeholder={PLACEHOLDER}
						disabled={isWorking}
						spellCheck={false}
						aria-describedby="deck-list-hint deck-list-summary"
						className="min-h-72 font-mono text-sm md:text-sm"
					/>
					<FieldDescription id="deck-list-hint">
						One card per line, like <code className="font-mono">4 Lightning Bolt</code> or{' '}
						<code className="font-mono">1x Sol Ring (C21) 263</code>. A lone first block of one or two cards is read
						as the commander. Headers like <code className="font-mono">Commander</code>,{' '}
						<code className="font-mono">Deck</code> and <code className="font-mono">Sideboard</code> also work.
					</FieldDescription>
				</Field>
			</FieldGroup>

			<ParseSummary summary={summary} errors={parsed.errors} />

			{state.status === 'review' && (
				<MissingCardsAlert
					missing={state.missing}
					onImportAnyway={importAnyway}
					onApplySuggestion={applySuggestion}
					foundCount={state.resolved.length}
				/>
			)}

			{state.status === 'error' && (
				<Alert variant="destructive">
					<CircleAlertIcon />
					<AlertTitle>Could not import the deck</AlertTitle>
					<AlertDescription>{state.message}</AlertDescription>
					<AlertAction>
						<Button type="submit" variant="outline" size="sm">
							Try again
						</Button>
					</AlertAction>
				</Alert>
			)}

			<div className="flex flex-wrap items-center gap-3">
				<Button type="submit" disabled={!canSubmit}>
					{isWorking && <Spinner data-icon="inline-start" aria-hidden="true" />}
					Import deck
				</Button>
				<p role="status" aria-live="polite" className="text-sm text-muted-foreground">
					{progress}
				</p>
			</div>
		</form>
	);
}

interface ParseSummaryProps {
	summary: DeckListSummary;
	errors: DeckListError[];
}

function ParseSummary({ summary, errors }: ParseSummaryProps) {
	const { totalCards, uniqueCards, commanders, errorCount, skippedCount } = summary;

	return (
		<section id="deck-list-summary" aria-live="polite" className="flex flex-col gap-2 text-sm">
			{totalCards === 0 && errorCount === 0 ? (
				<p className="text-muted-foreground">Paste a list to see a summary.</p>
			) : (
				<p>
					{plural(totalCards, 'card')} · {plural(uniqueCards, 'unique card')}
					{commanders.length > 0 && <> · Commander: {commanders.join(' & ')}</>}
					{skippedCount > 0 && <> · {skippedCount} maybeboard skipped</>}
					{errorCount > 0 && (
						<span className="text-destructive"> · {plural(errorCount, 'line')} with errors</span>
					)}
				</p>
			)}
			{errors.length > 0 && (
				<ul className="flex flex-col gap-1 text-destructive">
					{errors.slice(0, 5).map((error) => (
						<li key={error.line}>
							Line {error.line}: <code className="font-mono">{error.text}</code> — {error.reason}
						</li>
					))}
					{errors.length > 5 && <li>And {errors.length - 5} more.</li>}
				</ul>
			)}
		</section>
	);
}

interface MissingCardsAlertProps {
	missing: MissingCard[];
	foundCount: number;
	onImportAnyway: () => void;
	onApplySuggestion: (from: string, to: string) => void;
}

function MissingCardsAlert({ missing, foundCount, onImportAnyway, onApplySuggestion }: MissingCardsAlertProps) {
	return (
		<Alert>
			<TriangleAlertIcon />
			<AlertTitle>{plural(missing.length, 'card')} not found on Scryfall</AlertTitle>
			<AlertDescription className="flex flex-col gap-3">
				<ul className="flex flex-col gap-1">
					{missing.map(({ name, suggestion }) => (
						<li key={name}>
							<span className="font-medium text-foreground">{name}</span>
							{suggestion && (
								<>
									{' '}
									— did you mean{' '}
									<Button
										type="button"
										variant="link"
										className="h-auto p-0"
										onClick={() => onApplySuggestion(name, suggestion)}
									>
										{suggestion}
									</Button>
									?
								</>
							)}
						</li>
					))}
				</ul>
				<p>Fix the names in the list and import again, or import the other cards without them.</p>
				<div>
					<Button type="button" variant="outline" size="sm" onClick={onImportAnyway} disabled={foundCount === 0}>
						Import anyway
					</Button>
				</div>
			</AlertDescription>
		</Alert>
	);
}
