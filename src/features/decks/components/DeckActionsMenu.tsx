import { EllipsisVerticalIcon, PencilIcon, Trash2Icon } from 'lucide-react';
import type { Ref } from 'react';
import { Button } from '@/shared/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/shared/ui/dropdown-menu';

interface DeckActionsMenuProps {
	deckName: string;
	onRename: () => void;
	onDelete: () => void;
	triggerRef?: Ref<HTMLButtonElement>;
	// Extra attributes for the trigger, e.g. a data hook to find it again for focus restoration.
	triggerProps?: Record<`data-${string}`, string>;
	triggerVariant?: 'ghost' | 'secondary' | 'outline';
	className?: string;
}

// The "⋮" menu with the per-deck actions; the dialogs themselves live in the parent.
export function DeckActionsMenu({
	deckName,
	onRename,
	onDelete,
	triggerRef,
	triggerProps,
	triggerVariant = 'ghost',
	className,
}: DeckActionsMenuProps) {
	return (
		<DropdownMenu>
			<DropdownMenuTrigger
				ref={triggerRef}
				{...triggerProps}
				className={className}
				render={<Button variant={triggerVariant} size="icon" aria-label={`More actions for ${deckName}`} />}
			>
				<EllipsisVerticalIcon />
			</DropdownMenuTrigger>
			<DropdownMenuContent align="end" className="w-auto">
				<DropdownMenuItem onClick={onRename}>
					<PencilIcon />
					Rename
				</DropdownMenuItem>
				<DropdownMenuItem variant="destructive" onClick={onDelete}>
					<Trash2Icon />
					Delete
				</DropdownMenuItem>
			</DropdownMenuContent>
		</DropdownMenu>
	);
}
