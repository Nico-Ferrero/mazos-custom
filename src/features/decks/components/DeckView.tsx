import { withBase } from '@/shared/lib/paths';
import { CircleAlertIcon, LayersIcon, PencilIcon, PrinterIcon } from 'lucide-react';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { cn } from '@/shared/lib/utils';
import { scryfallApi, spaceScryfallRequest } from '@/core/api/scryfall.client';
import { getCardEditorHref, isCustomized } from '@/features/card-custom/customization';
import { isCustomizable } from '@/features/card-custom/card-styles';
import { Alert, AlertDescription, AlertTitle } from '@/shared/ui/alert';
import { Badge } from '@/shared/ui/badge';
import { Button } from '@/shared/ui/button';
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/shared/ui/empty';
import { Label } from '@/shared/ui/label';
import { Skeleton } from '@/shared/ui/skeleton';
import { Switch } from '@/shared/ui/switch';
import { PageTrail } from '@/shared/components/PageTrail';
import { DEFAULT_DECK_DENSITY, readDeckDensity, writeDeckDensity, type DeckDensity } from '../deck-density';
import { getDeck, refreshCardSnapshots } from '../deck-repository';
import { backfillDeckSnapshots } from '../snapshot-backfill';
import { getDeckCardKey, getDeckImageTiles } from '../deck-images';
import { countCards, groupBySection } from '../deck-sections';
import type { Deck, DeckCard } from '../deck.types';
import { CardPreview } from './CardPreview';
import { DeckActionsMenu } from './DeckActionsMenu';
import { DeleteDeckDialog } from './DeleteDeckDialog';
import { RenameDeckDialog } from './RenameDeckDialog';
import { DeckImageGrid } from './DeckImageGrid';

type DeckState =
	| { status: 'loading' }
	| { status: 'not-found' }
	| { status: 'error' }
	| { status: 'success'; deck: Deck };

const SITE_NAME = 'Mazos Custom';
const DECKS_LINK = { label: 'My decks', href: withBase('/decks') };

const TRAIL_LABELS: Record<Exclude<DeckState['status'], 'success'>, string | undefined> = {
	loading: undefined,
	'not-found': 'Deck not found',
	error: 'Deck',
};

// Minimal read-only view of a saved deck (/deck?id=). The full editor comes later.
export function DeckView() {
	const [state, setState] = useState<DeckState>({ status: 'loading' });
	// The card under the pointer (or focus), shared by the list and the image grid.
	const [highlightedKey, setHighlightedKey] = useState<string | null>(null);
	// Starts at the default so the server markup and the first client render match;
	// the stored choice is applied right after mount.
	const [density, setDensity] = useState<DeckDensity>(DEFAULT_DECK_DENSITY);
	const compact = density === 'compact';
	const [openDialog, setOpenDialog] = useState<'rename' | 'delete' | null>(null);
	const menuTriggerRef = useRef<HTMLButtonElement>(null);
	const deckCards = state.status === 'success' ? state.deck.cards : null;
	const groups = useMemo(() => (deckCards ? groupBySection(deckCards) : []), [deckCards]);
	const tiles = useMemo(() => (deckCards ? getDeckImageTiles(deckCards) : []), [deckCards]);

	useEffect(() => {
		setDensity(readDeckDensity());
	}, []);

	useEffect(() => {
		const id = new URLSearchParams(window.location.search).get('id');
		if (!id) {
			setState({ status: 'not-found' });
			return;
		}
		let active = true;
		const controller = new AbortController();
		getDeck(id)
			.then((deck) => {
				if (!active) return;
				setState(deck ? { status: 'success', deck } : { status: 'not-found' });
				if (!deck) return;
				document.title = `${deck.name} · ${SITE_NAME}`;
				// Older decks lack the rules text Full art needs: complete them quietly in the background.
				backfillDeckSnapshots(deck, {
					api: scryfallApi,
					space: spaceScryfallRequest,
					signal: controller.signal,
					save: refreshCardSnapshots,
				})
					.then((updated) => active && updated && setState({ status: 'success', deck: updated }))
					.catch(() => undefined);
			})
			.catch(() => active && setState({ status: 'error' }));
		return () => {
			active = false;
			controller.abort();
		};
	}, []);

	const handleCompactChange = (checked: boolean) => {
		const next: DeckDensity = checked ? 'compact' : 'comfortable';
		setDensity(next);
		writeDeckDensity(next);
	};

	// Shown in every state; the deck name fills in once it has loaded.
	const trail = (
		<PageTrail
			parent={DECKS_LINK}
			back={DECKS_LINK}
			current={state.status === 'success' ? state.deck.name : TRAIL_LABELS[state.status]}
			className={cn('shrink-0', compact ? 'mb-2' : 'mb-4')}
		/>
	);

	if (state.status === 'loading') {
		return (
			<>
				{trail}
				<div aria-busy="true" className="flex flex-col gap-3">
					<p className="sr-only">Loading deck</p>
					<Skeleton className="h-8 w-64" />
					<Skeleton className="h-4 w-32" />
					<Skeleton className="h-48 w-full" />
				</div>
			</>
		);
	}

	if (state.status === 'error') {
		return (
			<>
				{trail}
				<Alert variant="destructive">
					<CircleAlertIcon />
					<AlertTitle>Could not open the deck</AlertTitle>
					<AlertDescription>This browser could not read its saved decks.</AlertDescription>
				</Alert>
			</>
		);
	}

	if (state.status === 'not-found') {
		return (
			<>
				{trail}
				<Empty>
					<EmptyHeader>
						<EmptyMedia variant="icon">
							<LayersIcon />
						</EmptyMedia>
						<EmptyTitle>Deck not found</EmptyTitle>
						<EmptyDescription>This deck does not exist in this browser. Decks are saved only on the device that made them.</EmptyDescription>
					</EmptyHeader>
					<EmptyContent>
						<Button render={<a href={withBase('/deck/import')} />} nativeButton={false}>
							Import a deck
						</Button>
					</EmptyContent>
				</Empty>
			</>
		);
	}

	const { deck } = state;
	const total = countCards(deck.cards);
	const dialogDeck = { id: deck.id, name: deck.name, cardCount: total };
	const closeDialog = (open: boolean) => {
		if (!open) setOpenDialog(null);
	};

	return (
		<>
			{trail}
			<article className={cn('flex flex-col lg:min-h-0 lg:flex-1', compact ? 'gap-3' : 'gap-6')}>
				<header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
					<div className="flex flex-col gap-1">
						<h1 className={cn('font-semibold tracking-tight', compact ? 'text-xl' : 'text-2xl')}>{deck.name}</h1>
						<p className="text-sm text-muted-foreground">
							{total} {total === 1 ? 'card' : 'cards'}
						</p>
					</div>
					<div className="flex items-center gap-3">
						<Label className="text-muted-foreground">
							<Switch checked={compact} onCheckedChange={handleCompactChange} />
							Compact
						</Label>
						<Button
							variant="outline"
							nativeButton={false}
							render={<a href={withBase(`/deck/print?id=${encodeURIComponent(deck.id)}`)} />}
						>
							<PrinterIcon data-icon="inline-start" />
							Print
						</Button>
						<DeckActionsMenu
							deckName={deck.name}
							triggerRef={menuTriggerRef}
							triggerVariant="outline"
							onRename={() => setOpenDialog('rename')}
							onDelete={() => setOpenDialog('delete')}
						/>
					</div>
					<RenameDeckDialog
						deck={dialogDeck}
						open={openDialog === 'rename'}
						onOpenChange={closeDialog}
						finalFocus={menuTriggerRef}
						onRenamed={(renamed) => {
							setOpenDialog(null);
							setState({ status: 'success', deck: renamed });
							document.title = `${renamed.name} · ${SITE_NAME}`;
						}}
					/>
					<DeleteDeckDialog
						deck={dialogDeck}
						open={openDialog === 'delete'}
						onOpenChange={closeDialog}
						finalFocus={false}
						onDeleted={() => window.location.assign(withBase('/decks'))}
					/>
				</header>
				{/* On large screens both columns fill the remaining height and scroll on their own. */}
				<div
					className={cn(
						'grid items-start lg:min-h-0 lg:flex-1 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:grid-rows-[minmax(0,1fr)] lg:items-stretch',
						compact ? 'gap-4' : 'gap-8',
					)}
				>
					<div
						className={cn(
							'grid content-start lg:overflow-y-auto lg:overscroll-contain lg:scrollbar-thin lg:scroll-fade-b',
							compact
								? 'gap-x-4 gap-y-3 sm:grid-cols-[repeat(auto-fill,minmax(13rem,1fr))]'
								: 'gap-6 sm:grid-cols-[repeat(auto-fill,minmax(15rem,1fr))]',
						)}
					>
						{groups.map((group) => (
							<section
								key={group.section}
								aria-labelledby={`deck-section-${group.section}`}
								className={cn('flex flex-col', compact ? 'gap-1' : 'gap-2')}
							>
								<h2
									id={`deck-section-${group.section}`}
									className={cn('font-medium text-muted-foreground', compact ? 'text-xs' : 'text-sm')}
								>
									{group.label} ({group.count})
								</h2>
								<ul className={cn('flex flex-col', compact ? 'text-xs' : 'gap-0.5 text-sm')}>
									{group.cards.map((card) => {
										const key = getDeckCardKey(card);
										return (
											<DeckCardRow
												key={key}
												deckId={deck.id}
												card={card}
												cardKey={key}
												compact={compact}
												highlighted={key === highlightedKey}
												onHighlight={setHighlightedKey}
											/>
										);
									})}
								</ul>
							</section>
						))}
					</div>
					<DeckImageGrid
						deckId={deck.id}
						tiles={tiles}
						density={density}
						highlightedKey={highlightedKey}
						onHighlight={setHighlightedKey}
						className="lg:h-full lg:overflow-y-auto lg:overscroll-contain lg:scrollbar-thin lg:scroll-fade-b"
					/>
				</div>
			</article>
		</>
	);
}

interface DeckCardRowProps {
	deckId: string;
	card: DeckCard;
	cardKey: string;
	compact: boolean;
	highlighted: boolean;
	onHighlight: (key: string | null) => void;
}

// Memoized so a hover change re-renders only the two rows whose highlight changed.
const DeckCardRow = memo(function DeckCardRow({ deckId, card, cardKey, compact, highlighted, onHighlight }: DeckCardRowProps) {
	const name = card.customName ?? card.name;
	const customizable = isCustomizable(card.card);
	return (
		<li
			onMouseEnter={() => onHighlight(cardKey)}
			onMouseLeave={() => onHighlight(null)}
			onFocus={() => onHighlight(cardKey)}
			onBlur={() => onHighlight(null)}
			className={cn('group/row flex items-center gap-2 rounded-sm px-1', !compact && 'py-0.5', highlighted && 'bg-muted')}
		>
			<span className="w-6 shrink-0 text-right tabular-nums text-muted-foreground">{card.quantity}</span>
			{/* At least 24px tall in both densities (WCAG 2.5.8 target size). */}
			<CardPreview card={card} className="flex min-h-6 min-w-0 items-center hover:underline">
				<span className="truncate">{name}</span>
			</CardPreview>
			{isCustomized(card) && (
				<Badge variant="outline" className={cn(compact && 'h-4 px-1.5 text-[0.65rem]')}>
					Custom
				</Badge>
			)}
			{customizable && (
				<Button
					variant="ghost"
					size="icon-xs"
					nativeButton={false}
					render={<a href={getCardEditorHref(deckId, cardKey)} />}
					aria-label={`Customize ${name}`}
					title="Customize"
					className="ml-auto opacity-0 group-hover/row:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100"
				>
					<PencilIcon />
				</Button>
			)}
		</li>
	);
});
