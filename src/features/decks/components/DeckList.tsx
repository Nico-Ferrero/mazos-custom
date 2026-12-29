import { withBase } from '@/shared/lib/paths';
import { CircleAlertIcon, LayersIcon, RotateCwIcon, UploadIcon } from 'lucide-react';
import { useRef, useState } from 'react';
import { Alert, AlertAction, AlertDescription, AlertTitle } from '@/shared/ui/alert';
import { Button } from '@/shared/ui/button';
import { Card, CardContent, CardDescription, CardTitle } from '@/shared/ui/card';
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/shared/ui/empty';
import { Skeleton } from '@/shared/ui/skeleton';
import { formatUpdatedAt, type DeckSummary } from '../deck-summary';
import { useDeckList } from '../use-deck-list';
import { DeckActionsMenu } from './DeckActionsMenu';
import { DeleteDeckDialog } from './DeleteDeckDialog';
import { RenameDeckDialog } from './RenameDeckDialog';
import { SampleDeckButton } from './SampleDeckButton';

type DeckAction = { type: 'rename' | 'delete'; deck: DeckSummary };

const GRID_CLASSES = 'grid gap-4 grid-cols-[repeat(auto-fill,minmax(min(100%,16rem),1fr))]';
const SKELETON_COUNT = 6;

// The /decks page: every deck saved in this browser, most recently updated first.
export function DeckList() {
	const { state, reload, refresh } = useDeckList();
	// The deck the open dialog acts on; kept after closing so the exit animation still has its data.
	const [action, setAction] = useState<DeckAction | null>(null);
	const [dialogOpen, setDialogOpen] = useState(false);
	const headingRef = useRef<HTMLHeadingElement>(null);
	// Where focus goes once a dialog closes. A ref because Base UI restores focus after the
	// exit animation, when `action` has already been cleared.
	const focusTargetRef = useRef<{ deckId: string; deleted: boolean } | null>(null);

	const openAction = (type: DeckAction['type'], deck: DeckSummary) => {
		focusTargetRef.current = { deckId: deck.id, deleted: false };
		setAction({ type, deck });
		setDialogOpen(true);
	};

	const handleOpenChangeComplete = (open: boolean) => {
		if (!open) setAction(null);
	};

	// Back to the deck's menu button, or to the list heading when the deck is gone.
	const finalFocus = () => {
		const target = focusTargetRef.current;
		const trigger =
			target && !target.deleted
				? document.querySelector<HTMLElement>(`[data-deck-actions="${CSS.escape(target.deckId)}"]`)
				: null;
		if (trigger?.isConnected) return trigger;
		return headingRef.current?.isConnected ? headingRef.current : true;
	};

	if (state.status === 'loading') {
		return (
			<div aria-busy="true" className={GRID_CLASSES}>
				<p className="sr-only">Loading decks</p>
				{Array.from({ length: SKELETON_COUNT }, (_, index) => (
					<div key={index} className="flex flex-col gap-3">
						<Skeleton className="aspect-[4/3] w-full rounded-xl" />
						<Skeleton className="h-4 w-3/4" />
						<Skeleton className="h-3 w-1/2" />
					</div>
				))}
			</div>
		);
	}

	if (state.status === 'error') {
		return (
			<Alert variant="destructive">
				<CircleAlertIcon />
				<AlertTitle>Could not load your decks</AlertTitle>
				<AlertDescription>This browser could not read its saved decks.</AlertDescription>
				<AlertAction>
					<Button variant="outline" size="sm" onClick={reload}>
						<RotateCwIcon />
						Retry
					</Button>
				</AlertAction>
			</Alert>
		);
	}

	const { decks } = state;

	if (decks.length === 0) {
		return (
			<Empty className="border">
				<EmptyHeader>
					<EmptyMedia variant="icon">
						<LayersIcon />
					</EmptyMedia>
					<EmptyTitle>No decks yet</EmptyTitle>
					<EmptyDescription>Import a decklist to save it in this browser.</EmptyDescription>
				</EmptyHeader>
				<EmptyContent className="flex-row flex-wrap justify-center gap-3">
					<ImportDeckButton />
					{import.meta.env.DEV && <SampleDeckButton onCreated={refresh} />}
				</EmptyContent>
			</Empty>
		);
	}

	return (
		<section aria-labelledby="deck-list-heading" className="flex flex-col gap-4">
			<header className="flex flex-wrap items-center justify-between gap-3">
				<h2 id="deck-list-heading" ref={headingRef} tabIndex={-1} className="text-sm text-muted-foreground outline-none">
					{decks.length} {decks.length === 1 ? 'deck' : 'decks'}
				</h2>
				<div className="flex flex-wrap gap-3">
					{import.meta.env.DEV && <SampleDeckButton onCreated={refresh} />}
					<ImportDeckButton />
				</div>
			</header>
			<ul className={GRID_CLASSES}>
				{decks.map((deck) => (
					<li key={deck.id}>
						<DeckListItem
							deck={deck}
							onRename={() => openAction('rename', deck)}
							onDelete={() => openAction('delete', deck)}
						/>
					</li>
				))}
			</ul>
			<RenameDeckDialog
				deck={action?.type === 'rename' ? action.deck : null}
				open={dialogOpen && action?.type === 'rename'}
				onOpenChange={setDialogOpen}
				onOpenChangeComplete={handleOpenChangeComplete}
				finalFocus={finalFocus}
				onRenamed={() => {
					setDialogOpen(false);
					refresh();
				}}
			/>
			<DeleteDeckDialog
				deck={action?.type === 'delete' ? action.deck : null}
				open={dialogOpen && action?.type === 'delete'}
				onOpenChange={setDialogOpen}
				onOpenChangeComplete={handleOpenChangeComplete}
				finalFocus={finalFocus}
				onDeleted={() => {
					if (focusTargetRef.current) focusTargetRef.current.deleted = true;
					setDialogOpen(false);
					refresh();
				}}
			/>
		</section>
	);
}

function ImportDeckButton() {
	return (
		<Button render={<a href={withBase('/deck/import')} />} nativeButton={false}>
			<UploadIcon />
			Import a deck
		</Button>
	);
}

interface DeckListItemProps {
	deck: DeckSummary;
	onRename: () => void;
	onDelete: () => void;
}

// The whole card opens the deck through a stretched link (the title's ::after covers the card);
// the actions menu sits above that overlay as a sibling, so no button is nested inside the <a>.
function DeckListItem({ deck, onRename, onDelete }: DeckListItemProps) {
	const updated = formatUpdatedAt(deck.updatedAt);
	return (
		<Card className="relative h-full pt-0 transition-shadow duration-150 hover:ring-foreground/25 has-[a:focus-visible]:ring-3 has-[a:focus-visible]:ring-ring/50">
			{deck.coverImage ? (
				<img
					src={deck.coverImage}
					alt=""
					width={626}
					height={457}
					loading="lazy"
					decoding="async"
					className="aspect-[4/3] w-full bg-muted object-cover object-top"
				/>
			) : (
				<span className="flex aspect-[4/3] w-full items-center justify-center bg-muted text-muted-foreground">
					<LayersIcon aria-hidden="true" />
				</span>
			)}
			<CardContent className="flex flex-col gap-1">
				<CardTitle className="truncate">
					<a
						href={withBase(`/deck?id=${encodeURIComponent(deck.id)}`)}
						className="outline-none after:absolute after:inset-0 after:rounded-xl after:content-['']"
					>
						{deck.name}
					</a>
				</CardTitle>
				{deck.commanderNames.length > 0 && (
					<CardDescription className="truncate">{deck.commanderNames.join(' · ')}</CardDescription>
				)}
				<p className="text-xs text-muted-foreground">
					{deck.cardCount} {deck.cardCount === 1 ? 'card' : 'cards'}
					{updated && (
						<>
							{' · Updated '}
							<time dateTime={deck.updatedAt}>{updated}</time>
						</>
					)}
				</p>
			</CardContent>
			<DeckActionsMenu
				deckName={deck.name}
				triggerProps={{ 'data-deck-actions': deck.id }}
				triggerVariant="secondary"
				className="absolute top-2 right-2 z-10 shadow-sm"
				onRename={onRename}
				onDelete={onDelete}
			/>
		</Card>
	);
}
