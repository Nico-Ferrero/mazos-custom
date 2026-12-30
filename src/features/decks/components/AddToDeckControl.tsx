import { CheckCircle2Icon, ChevronDownIcon, CircleAlertIcon, PlusIcon } from 'lucide-react';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { ScryfallCard } from '@/core/api/scryfall.types';
import { withBase } from '@/shared/lib/paths';
import { Alert, AlertDescription } from '@/shared/ui/alert';
import { Button } from '@/shared/ui/button';
import { NumberField, NumberFieldGroup } from '@/shared/ui/number-field';
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuGroup,
	DropdownMenuItem,
	DropdownMenuLabel,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from '@/shared/ui/dropdown-menu';
import { Spinner } from '@/shared/ui/spinner';
import { ToggleGroup, ToggleGroupItem } from '@/shared/ui/toggle-group';
import { canBeCommander, formatAddedMessage, parseCopies } from '../add-card';
import { MAX_QUANTITY } from '@/features/deck-import/parse-deck-list';
import { addCardToDeck, listDecks } from '../deck-repository';
import { summarizeDeck, type DeckSummary } from '../deck-summary';
import type { Deck, DeckSection } from '../deck.types';
import { NewDeckWithCardDialog } from './NewDeckWithCardDialog';

const SECTION_LABELS: Record<DeckSection, string> = { main: 'Main', sideboard: 'Sideboard', commander: 'Commander' };
const SECTION_ORDER: DeckSection[] = ['main', 'sideboard', 'commander'];
const MENU_LABELS: Record<DeckSection, string> = {
	main: 'Add to the main deck of',
	sideboard: 'Add to the sideboard of',
	commander: 'Add as a commander of',
};

type DecksState = { status: 'loading' } | { status: 'error' } | { status: 'success'; decks: DeckSummary[] };
type Feedback = { kind: 'added'; message: string; deckId: string } | { kind: 'error'; message: string };

const deckHref = (id: string) => withBase(`/deck?id=${encodeURIComponent(id)}`);

// Adds the shown printing to a saved deck (or to a new one) in the chosen section.
export function AddToDeckControl({ card }: { card: ScryfallCard }) {
	const sectionLabelId = useId();
	const copiesId = useId();
	const copiesHintId = useId();
	const triggerRef = useRef<HTMLButtonElement>(null);
	const commanderAllowed = canBeCommander(card);
	const [chosenSection, setSection] = useState<DeckSection>('main');
	const section = chosenSection === 'commander' && !commanderAllowed ? 'main' : chosenSection;
	const [decks, setDecks] = useState<DecksState>({ status: 'loading' });
	const [saving, setSaving] = useState(false);
	const [copiesValue, setCopiesValue] = useState<number | null>(1);
	const copies = parseCopies(copiesValue === null ? '' : String(copiesValue));
	const [dialogOpen, setDialogOpen] = useState(false);
	const [feedback, setFeedback] = useState<Feedback | null>(null);

	// Loaded ahead of time (and refreshed after each change or when the window regains focus) so
	// the list never reorders under the keyboard highlight while the menu is open.
	const loadDecks = useCallback(() => {
		listDecks()
			.then((all) => setDecks({ status: 'success', decks: all.map(summarizeDeck) }))
			.catch(() => setDecks({ status: 'error' }));
	}, []);

	useEffect(() => {
		loadDecks();
		window.addEventListener('focus', loadDecks);
		return () => window.removeEventListener('focus', loadDecks);
	}, [loadDecks]);

	const handleAdd = async (deck: DeckSummary) => {
		if (copies === null) return;
		setSaving(true);
		setFeedback(null);
		try {
			const result = await addCardToDeck(deck.id, card, { section, quantity: copies });
			if (result.status === 'added') {
				setFeedback({
					kind: 'added',
					message: formatAddedMessage(card.name, result.deck.name, section, result.quantity),
					deckId: result.deck.id,
				});
			} else if (result.status === 'not-found') {
				setFeedback({ kind: 'error', message: `${deck.name} no longer exists in this browser.` });
			} else {
				setFeedback({ kind: 'error', message: result.error });
			}
		} catch {
			setFeedback({ kind: 'error', message: 'This browser could not save the deck. Try again.' });
		} finally {
			setSaving(false);
			loadDecks();
		}
	};

	const handleCreated = (deck: Deck) => {
		setDialogOpen(false);
		loadDecks();
		setFeedback({ kind: 'added', message: formatAddedMessage(card.name, deck.name, section, deck.cards.find((entry) => entry.scryfallId === card.id && entry.section === section)?.quantity ?? copies ?? 1), deckId: deck.id });
	};

	return (
		<div className="flex flex-col gap-3">
			<div className="flex flex-wrap items-center gap-3">
				<DropdownMenu>
					<DropdownMenuTrigger ref={triggerRef} disabled={saving || copies === null} render={<Button />}>
						{saving ? <Spinner data-icon="inline-start" /> : <PlusIcon data-icon="inline-start" />}
						Add to deck
						<ChevronDownIcon data-icon="inline-end" />
					</DropdownMenuTrigger>
					<DropdownMenuContent className="w-auto min-w-56 max-w-80 max-h-80">
						<DropdownMenuGroup>
							<DropdownMenuLabel>{MENU_LABELS[section]}</DropdownMenuLabel>
							{decks.status === 'loading' && (
								<DropdownMenuItem disabled>
									<Spinner />
									Loading decks…
								</DropdownMenuItem>
							)}
							{decks.status === 'error' && <DropdownMenuItem disabled>Could not read your decks</DropdownMenuItem>}
							{decks.status === 'success' && decks.decks.length === 0 && (
								<DropdownMenuItem disabled>No decks yet</DropdownMenuItem>
							)}
							{decks.status === 'success' &&
								decks.decks.map((deck) => (
									<DropdownMenuItem key={deck.id} onClick={() => handleAdd(deck)}>
										<span className="min-w-0 flex-1 truncate">{deck.name}</span>
										<span className="ms-4 text-xs text-muted-foreground tabular-nums">
											{deck.cardCount} {deck.cardCount === 1 ? 'card' : 'cards'}
										</span>
									</DropdownMenuItem>
								))}
						</DropdownMenuGroup>
						<DropdownMenuSeparator />
						<DropdownMenuItem onClick={() => setDialogOpen(true)}>
							<PlusIcon />
							New deck…
						</DropdownMenuItem>
					</DropdownMenuContent>
				</DropdownMenu>

				<div className="flex items-center gap-2">
					<label htmlFor={copiesId} className="text-sm text-muted-foreground">
						Copies
					</label>
					<NumberField
						id={copiesId}
						value={copiesValue}
						onValueChange={setCopiesValue}
						min={1}
						max={MAX_QUANTITY}
						step={1}
						disabled={saving}
					>
						<NumberFieldGroup
							decrementLabel="One copy less"
							incrementLabel="One copy more"
							aria-invalid={copies === null || undefined}
							aria-describedby={copies === null ? copiesHintId : undefined}
							className="w-28"
						/>
					</NumberField>
				</div>

				<div className="flex items-center gap-2">
					<span id={sectionLabelId} className="text-sm text-muted-foreground">
						Section
					</span>
					<ToggleGroup
						variant="outline"
						size="sm"
						spacing={0}
						aria-labelledby={sectionLabelId}
						value={[section]}
						disabled={saving}
						onValueChange={(next) => {
							const value = SECTION_ORDER.find((option) => option === next[0]);
							if (value) setSection(value);
						}}
					>
						{SECTION_ORDER.map((option) => (
							<ToggleGroupItem
								key={option}
								value={option}
								disabled={option === 'commander' && !commanderAllowed}
							>
								{SECTION_LABELS[option]}
							</ToggleGroupItem>
						))}
					</ToggleGroup>
				</div>
			</div>

			{copies === null && (
				<p id={copiesHintId} className="text-sm text-destructive">
					Enter a whole number from 1 to {MAX_QUANTITY}.
				</p>
			)}

			<div aria-live="polite">
				{feedback?.kind === 'added' && (
					<Alert>
						<CheckCircle2Icon />
						<AlertDescription className="flex flex-wrap items-center gap-x-3 gap-y-1">
							<span>{feedback.message}</span>
							<a href={deckHref(feedback.deckId)} className="font-medium text-foreground underline underline-offset-4">
								Open deck
							</a>
						</AlertDescription>
					</Alert>
				)}
				{feedback?.kind === 'error' && (
					<Alert variant="destructive">
						<CircleAlertIcon />
						<AlertDescription>{feedback.message}</AlertDescription>
					</Alert>
				)}
			</div>

			<NewDeckWithCardDialog
				card={card}
				section={section}
				copies={copies ?? 1}
				open={dialogOpen}
				onOpenChange={setDialogOpen}
				onCreated={handleCreated}
				finalFocus={triggerRef}
			/>
		</div>
	);
}
