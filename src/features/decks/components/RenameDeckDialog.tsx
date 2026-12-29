import { CircleAlertIcon } from 'lucide-react';
import { useId, useRef, useState, type FormEvent } from 'react';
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
import { validateDeckName } from '../deck-name';
import { renameDeck } from '../deck-repository';
import type { Deck } from '../deck.types';

type FinalFocus = React.ComponentProps<typeof DialogContent>['finalFocus'];

interface RenameDeckDialogProps {
	deck: { id: string; name: string } | null;
	open: boolean;
	onOpenChange: (open: boolean) => void;
	onRenamed: (deck: Deck) => void;
	onOpenChangeComplete?: (open: boolean) => void;
	finalFocus?: FinalFocus;
}

// Renames a deck; only its name changes. Controlled by the parent so it can be opened from a menu.
export function RenameDeckDialog({ deck, open, onOpenChange, onRenamed, onOpenChangeComplete, finalFocus }: RenameDeckDialogProps) {
	const inputRef = useRef<HTMLInputElement>(null);
	const [pending, setPending] = useState(false);

	const handleOpenChange = (next: boolean) => {
		if (pending && !next) return;
		onOpenChange(next);
	};

	return (
		<Dialog open={open} onOpenChange={handleOpenChange} onOpenChangeComplete={onOpenChangeComplete}>
			<DialogContent
				initialFocus={() => {
					inputRef.current?.select();
					return inputRef.current ?? true;
				}}
				finalFocus={finalFocus}
			>
				{deck && (
					// The popup unmounts when closed, so the form state resets on every open.
					<RenameDeckForm
						deck={deck}
						inputRef={inputRef}
						pending={pending}
						setPending={setPending}
						onRenamed={onRenamed}
					/>
				)}
			</DialogContent>
		</Dialog>
	);
}

interface RenameDeckFormProps {
	deck: { id: string; name: string };
	inputRef: React.RefObject<HTMLInputElement | null>;
	pending: boolean;
	setPending: (pending: boolean) => void;
	onRenamed: (deck: Deck) => void;
}

function RenameDeckForm({ deck, inputRef, pending, setPending, onRenamed }: RenameDeckFormProps) {
	const inputId = useId();
	const errorId = useId();
	const [value, setValue] = useState(deck.name);
	const [error, setError] = useState<string | null>(null);
	const [saveFailed, setSaveFailed] = useState<string | null>(null);
	const normalized = validateDeckName(value);
	const unchanged = normalized.ok && normalized.name === deck.name;

	const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		if (pending || unchanged) return;
		if (!normalized.ok) {
			setError(normalized.error);
			inputRef.current?.focus();
			return;
		}
		setPending(true);
		setSaveFailed(null);
		try {
			const renamed = await renameDeck(deck.id, normalized.name);
			if (renamed) onRenamed(renamed);
			else setSaveFailed('This deck no longer exists in this browser.');
		} catch {
			setSaveFailed('This browser could not save the new name. Try again.');
		} finally {
			setPending(false);
		}
	};

	return (
		<form onSubmit={handleSubmit} noValidate className="grid gap-4">
			<DialogHeader>
				<DialogTitle>Rename deck</DialogTitle>
				<DialogDescription>Only the name changes; the cards stay as they are.</DialogDescription>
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
				<Button type="submit" disabled={pending || unchanged}>
					{pending && <Spinner />}
					Save
				</Button>
			</DialogFooter>
		</form>
	);
}
