import { CircleAlertIcon, ExternalLinkIcon, PlusIcon, SearchIcon, SearchXIcon } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { ScryfallCard } from '@/core/api/scryfall.types';
import { PageTrail } from '@/shared/components/PageTrail';
import { Alert, AlertAction, AlertDescription, AlertTitle } from '@/shared/ui/alert';
import { Badge } from '@/shared/ui/badge';
import { Button } from '@/shared/ui/button';
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/shared/ui/empty';
import { Separator } from '@/shared/ui/separator';
import { Skeleton } from '@/shared/ui/skeleton';
import { readLastSearchHref } from '@/features/card-search/last-search';
import { SetIcon } from '@/features/card-search/components/SetIcon';
import { EMPTY_FILTERS } from '@/features/card-search/search-query';
import { DEFAULT_SEARCH_STATE, SEARCH_PATH, buildSearchHref } from '@/features/card-search/search-url';
import { findSet, readCachedSets } from '@/features/card-search/sets';
import { getCardFaces } from '../card-details';
import { useCardDetails, type CardState, type PrintsState } from '../use-card-details';
import { CardFacePanel } from './CardFacePanel';
import { CARD_SHAPE_CLASSES, CardImage } from './CardImage';
import { CardPrintings } from './CardPrintings';

const SEARCH_LINK = { label: 'Search cards', href: SEARCH_PATH };

const LAYOUT_CLASSES = 'grid items-start gap-8 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:gap-12';

export function CardDetails() {
	const { cardState, printsState, retry } = useCardDetails();
	// The last search lives in sessionStorage, so it is read after hydration.
	const [backHref, setBackHref] = useState(SEARCH_PATH);
	useEffect(() => setBackHref(readLastSearchHref()), []);

	return (
		<div className="flex flex-col gap-6">
			<PageTrail
				parent={SEARCH_LINK}
				back={{ label: 'Back to search', href: backHref }}
				current={getTrailLabel(cardState)}
			/>
			<div aria-live="polite" aria-busy={cardState.status === 'loading'}>
				{cardState.status === 'loading' && (
					<>
						<p className="sr-only">Loading card</p>
						<CardDetailsSkeleton />
					</>
				)}
				{cardState.status === 'not-found' && <CardNotFound />}
				{cardState.status === 'error' && (
					<Alert variant="destructive">
						<CircleAlertIcon />
						<AlertTitle>Could not load this card</AlertTitle>
						<AlertDescription>Scryfall did not respond. Check your connection and try again.</AlertDescription>
						<AlertAction>
							<Button variant="outline" size="sm" onClick={retry}>
								Try again
							</Button>
						</AlertAction>
					</Alert>
				)}
				{cardState.status === 'success' && <CardDetailsView card={cardState.card} printsState={printsState} onRetry={retry} />}
			</div>
		</div>
	);
}

function getTrailLabel(cardState: CardState): string | undefined {
	switch (cardState.status) {
		case 'success':
			return cardState.card.name;
		case 'not-found':
			return 'Card not found';
		case 'error':
			return 'Card';
		default:
			return undefined;
	}
}

interface CardDetailsViewProps {
	card: ScryfallCard;
	printsState: PrintsState;
	onRetry: () => void;
}

function CardDetailsView({ card, printsState, onRetry }: CardDetailsViewProps) {
	const faces = getCardFaces(card);
	const isMultiFaced = faces.length > 1;
	const rarity = card.rarity ? card.rarity.charAt(0).toUpperCase() + card.rarity.slice(1) : undefined;

	return (
		<div className="flex flex-col gap-10">
			<article className={LAYOUT_CLASSES}>
				<div className="mx-auto w-full max-w-sm md:sticky md:inset-bs-24">
					<CardImage faces={faces} />
				</div>

				<div className="flex flex-col gap-6">
					<header className="flex flex-col gap-3">
						<h1 className="font-heading text-3xl font-bold text-balance">{card.name}</h1>
						<div className="flex flex-wrap items-center gap-2">
							{card.set_name && <SetBadge code={card.set} name={card.set_name} />}
							{card.collector_number && <Badge variant="outline">#{card.collector_number}</Badge>}
							{rarity && <Badge variant="secondary">{rarity}</Badge>}
						</div>
					</header>

					<div className="flex flex-col gap-4">
						{faces.map((face) => (
							<CardFacePanel key={face.name} face={face} showName={isMultiFaced} />
						))}
					</div>

					<Separator />

					<div className="flex flex-col gap-2">
						<div className="flex flex-wrap gap-3">
							<Button disabled aria-describedby="add-to-deck-hint">
								<PlusIcon data-icon="inline-start" />
								Add to deck
							</Button>
							{card.scryfall_uri && (
								<Button
									variant="outline"
									nativeButton={false}
									render={<a href={card.scryfall_uri} target="_blank" rel="noreferrer" />}
								>
									View on Scryfall
									<ExternalLinkIcon data-icon="inline-end" />
								</Button>
							)}
						</div>
						<p id="add-to-deck-hint" className="text-sm text-muted-foreground">
							Decks are coming next. You will be able to add this card to one of your decks from here.
						</p>
					</div>
				</div>
			</article>

			<CardPrintings state={printsState} currentId={card.id} onRetry={onRetry} />
		</div>
	);
}

// Links to the catalog filtered by this set. The icon comes from the set list the search page
// cached in this tab, so it costs no request; without it the badge shows the name only.
function SetBadge({ code, name }: { code: string | undefined; name: string }) {
	const iconUrl = useMemo(() => findSet(readCachedSets() ?? [], code)?.icon_svg_uri, [code]);
	if (!code) return <Badge variant="outline">{name}</Badge>;

	const href = buildSearchHref({ ...DEFAULT_SEARCH_STATE, filters: { ...EMPTY_FILTERS, set: code } });
	return (
		<Badge variant="outline" render={<a href={href} title={`See every card in ${name}`} />}>
			{iconUrl && <SetIcon src={iconUrl} className="size-3" />}
			{name}
		</Badge>
	);
}

function CardNotFound() {
	return (
		<Empty>
			<EmptyHeader>
				<EmptyMedia variant="icon">
					<SearchXIcon />
				</EmptyMedia>
				<EmptyTitle>Card not found</EmptyTitle>
				<EmptyDescription>This link does not point to a known card. Search the catalog to find the one you want.</EmptyDescription>
			</EmptyHeader>
			<EmptyContent>
				<Button nativeButton={false} render={<a href={SEARCH_PATH} />}>
					<SearchIcon data-icon="inline-start" />
					Search cards
				</Button>
			</EmptyContent>
		</Empty>
	);
}

function CardDetailsSkeleton() {
	return (
		<div className="flex flex-col gap-10" aria-hidden="true">
			<div className={LAYOUT_CLASSES}>
				<div className="mx-auto w-full max-w-sm">
					<Skeleton className={CARD_SHAPE_CLASSES} />
				</div>
				<div className="flex flex-col gap-6">
					<div className="flex flex-col gap-3">
						<Skeleton className="h-9 w-2/3" />
						<div className="flex gap-2">
							<Skeleton className="h-5 w-24" />
							<Skeleton className="h-5 w-12" />
							<Skeleton className="h-5 w-16" />
						</div>
					</div>
					<Skeleton className="h-56 w-full rounded-xl" />
					<Skeleton className="h-8 w-40" />
				</div>
			</div>
			<div className="flex flex-col gap-4">
				<Skeleton className="h-7 w-44" />
				<div className="flex gap-3 overflow-x-clip">
					{Array.from({ length: 6 }, (_, index) => (
						<Skeleton key={index} className="aspect-[488/680] w-28 shrink-0 rounded-[4.75%/3.5%]" />
					))}
				</div>
			</div>
		</div>
	);
}
