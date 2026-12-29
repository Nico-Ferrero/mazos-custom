import { CircleAlertIcon } from 'lucide-react';
import { useRef, useState } from 'react';
import { Alert, AlertDescription } from '@/shared/ui/alert';
import { Button } from '@/shared/ui/button';
import {
	AlertDialog,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
} from '@/shared/ui/alert-dialog';
import { Spinner } from '@/shared/ui/spinner';
import { deleteDeck } from '../deck-repository';

type FinalFocus = React.ComponentProps<typeof AlertDialogContent>['finalFocus'];

interface DeleteDeckDialogProps {
	deck: { id: string; name: string; cardCount: number } | null;
	open: boolean;
	onOpenChange: (open: boolean) => void;
	onDeleted: () => void;
	onOpenChangeComplete?: (open: boolean) => void;
	finalFocus?: FinalFocus;
}

// Confirms and deletes a deck. "Cancel" gets the initial focus so Enter never deletes by accident.
export function DeleteDeckDialog({ deck, open, onOpenChange, onDeleted, onOpenChangeComplete, finalFocus }: DeleteDeckDialogProps) {
	const cancelRef = useRef<HTMLButtonElement>(null);
	const [pending, setPending] = useState(false);
	const [failed, setFailed] = useState(false);

	const handleOpenChange = (next: boolean) => {
		if (pending && !next) return;
		if (next) setFailed(false);
		onOpenChange(next);
	};

	const handleDelete = async () => {
		if (!deck || pending) return;
		setPending(true);
		setFailed(false);
		try {
			await deleteDeck(deck.id);
			onDeleted();
		} catch {
			setFailed(true);
		} finally {
			setPending(false);
		}
	};

	const handleOpenChangeComplete = (isOpen: boolean) => {
		if (!isOpen) setFailed(false);
		onOpenChangeComplete?.(isOpen);
	};

	const cards = deck?.cardCount ?? 0;

	return (
		<AlertDialog open={open} onOpenChange={handleOpenChange} onOpenChangeComplete={handleOpenChangeComplete}>
			<AlertDialogContent initialFocus={cancelRef} finalFocus={finalFocus}>
				<AlertDialogHeader>
					<AlertDialogTitle className="break-words">Delete {deck?.name}?</AlertDialogTitle>
					<AlertDialogDescription>
						This removes the deck and its {cards} {cards === 1 ? 'card' : 'cards'} from this browser. This can't be
						undone.
					</AlertDialogDescription>
				</AlertDialogHeader>
				{failed && (
					<Alert variant="destructive">
						<CircleAlertIcon />
						<AlertDescription>This browser could not delete the deck. Try again.</AlertDescription>
					</Alert>
				)}
				<AlertDialogFooter>
					<AlertDialogCancel ref={cancelRef} disabled={pending}>
						Cancel
					</AlertDialogCancel>
					<Button variant="destructive" onClick={handleDelete} disabled={pending}>
						{pending && <Spinner />}
						Delete deck
					</Button>
				</AlertDialogFooter>
			</AlertDialogContent>
		</AlertDialog>
	);
}
