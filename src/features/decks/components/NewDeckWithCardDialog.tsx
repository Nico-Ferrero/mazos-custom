import { CircleAlertIcon } from 'lucide-react';
import { useId, useRef, useState, type FormEvent } from 'react';
import type { ScryfallCard } from '@/core/api/scryfall.types';
import { Alert, AlertDescription } from '@/shared/ui/alert';
import { Button } from '@/shared/ui/button';
import {
	Dialog,
	DialogClose,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from '@/shared/ui/dialog';
import { Field, FieldError, FieldLabel } from '@/shared/ui/field';
import { Input } from '@/shared/ui/input';
import { Spinner } from '@/shared/ui/spinner';
import { DECK_NAME_MAX_LENGTH, validateDeckName } from '../deck-name';
import { addCardToDeck, createDeckWithCard } from '../deck-repository';
import type { Deck, DeckSection } from '../deck.types';

type FinalFocus = React.ComponentProps<typeof DialogContent>['finalFocus'];

interface NewDeckWithCardDialogProps {
	card: ScryfallCard;
	section: DeckSection;
	copies: number;
	open: boolean;
	onOpenChange: (open: boolean) => void;
	onCreated: (deck: Deck) => void;
	finalFocus?: FinalFocus;
}

// Creates a new deck that starts with one copy of the given card.
export function NewDeckWithCardDialog({ card, section, copies, open, onOpenChange, onCreated, finalFocus }: NewDeckWithCardDialogProps) {
	const inputRef = useRef<HTMLInputElement>(null);
	const [pending, setPending] = useState(false);

	const handleOpenChange = (next: boolean) => {
		if (pending && !next) return;
		onOpenChange(next);
	};

	return (
		<Dialog open={open} onOpenChange={handleOpenChange}>
			<DialogContent
				initialFocus={() => {
					inputRef.current?.select();
					return inputRef.current ?? true;
				}}
				finalFocus={finalFocus}
			>
				{/* The popup unmounts when closed, so the form state resets on every open. */}
				<NewDeckForm
					card={card}
					section={section}
					copies={copies}
					inputRef={inputRef}
					pending={pending}
					setPending={setPending}
					onCreated={onCreated}
				/>
			</DialogContent>
		</Dialog>
	);
}

interface NewDeckFormProps {
	card: ScryfallCard;
	section: DeckSection;
	copies: number;
	inputRef: React.RefObject<HTMLInputElement | null>;
	pending: boolean;
	setPending: (pending: boolean) => void;
	onCreated: (deck: Deck) => void;
}

function NewDeckForm({ card, section, copies, inputRef, pending, setPending, onCreated }: NewDeckFormProps) {
	const inputId = useId();
	const errorId = useId();
	const [value, setValue] = useState(`${card.name} deck`.slice(0, DECK_NAME_MAX_LENGTH));
	const [error, setError] = useState<string | null>(null);
	const [saveFailed, setSaveFailed] = useState<string | null>(null);

	const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		if (pending) return;
		const normalized = validateDeckName(value);
		if (!normalized.ok) {
			setError(normalized.error);
			inputRef.current?.focus();
			return;
		}
		setPending(true);
		setSaveFailed(null);
		try {
			const deck = await createDeckWithCard(normalized.name, card, section);
			// Extra copies go through the same add path, so the quantity cap and commander rules apply.
			const result = copies > 1 ? await addCardToDeck(deck.id, card, { section, quantity: copies - 1 }) : null;
			onCreated(result?.status === 'added' ? result.deck : deck);
		} catch {
			setSaveFailed('This browser could not save the deck. Try again.');
		} finally {
			setPending(false);
		}
	};

	return (
		<form onSubmit={handleSubmit} noValidate className="grid gap-4">
			<DialogHeader>
				<DialogTitle>New deck</DialogTitle>
				<DialogDescription>
					The deck starts with {copies > 1 ? `${copies} copies of ${card.name}` : card.name}
					{section === 'main' ? '' : section === 'sideboard' ? ' in the sideboard' : ' as its commander'}.
				</DialogDescription>
			</DialogHeader>
			<Field data-invalid={error ? true : undefined}>
				<FieldLabel htmlFor={inputId}>Deck name</FieldLabel>
				<Input
					ref={inputRef}
					id={inputId}
					name="name"
					value={value}
					onChange={(event) => {
						setValue(event.target.value);
						setError(null);
					}}
					autoComplete="off"
					spellCheck={false}
					disabled={pending}
					aria-invalid={error ? true : undefined}
					aria-describedby={error ? errorId : undefined}
				/>
				{error && <FieldError id={errorId}>{error}</FieldError>}
			</Field>
			{saveFailed && (
				<Alert variant="destructive">
					<CircleAlertIcon />
					<AlertDescription>{saveFailed}</AlertDescription>
				</Alert>
			)}
			<DialogFooter>
				<DialogClose render={<Button type="button" variant="outline" disabled={pending} />}>Cancel</DialogClose>
				<Button type="submit" disabled={pending}>
					{pending && <Spinner />}
					Create
				</Button>
			</DialogFooter>
		</form>
	);
}
