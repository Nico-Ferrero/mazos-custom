import { withBase } from '@/shared/lib/paths';
import type { ReactNode } from 'react';
import type { ScryfallCard } from '@/core/api/scryfall.types';
import { getCardFaces, type CardFaceView } from '@/features/card-details/card-details';
import { getStats } from '@/features/card-details/components/CardFacePanel';
import { RulesText, SymbolText } from '@/features/card-details/components/SymbolText';
import { getCustomTypeLine } from '@/features/card-custom/type-line';
import { useCustomCardImage } from '@/features/card-custom/use-custom-card-image';
import { cn } from '@/shared/lib/utils';
import { HoverCard, HoverCardContent, HoverCardTrigger } from '@/shared/ui/hover-card';
import { Separator } from '@/shared/ui/separator';
import { Skeleton } from '@/shared/ui/skeleton';
import { getDeckCardImage } from '../deck-images';
import type { DeckCard } from '../deck.types';
import { useCardPreview } from '../use-card-preview';

// Long enough that sweeping the mouse down the list opens nothing (and fetches nothing).
const OPEN_DELAY_MS = 300;
const CLOSE_DELAY_MS = 150;

// shadcn's fade + zoom + slide; reduced motion keeps only the fade.
const POPUP_MOTION = 'motion-reduce:zoom-in-100 motion-reduce:zoom-out-100 motion-reduce:slide-in-from-left-0';

interface CardPreviewProps {
	card: DeckCard;
	className?: string;
	children: ReactNode;
}

// The card name link in the deck list; hovering or focusing it previews the full card.
export function CardPreview({ card, className, children }: CardPreviewProps) {
	return (
		<HoverCard>
			<HoverCardTrigger
				href={withBase(`/card?id=${encodeURIComponent(card.scryfallId)}`)}
				delay={OPEN_DELAY_MS}
				closeDelay={CLOSE_DELAY_MS}
				className={className}
			>
				{children}
			</HoverCardTrigger>
			<HoverCardContent
				side="right"
				align="start"
				sideOffset={12}
				className={cn('max-h-(--available-height) w-[min(34rem,calc(100vw-2rem))] overflow-y-auto p-3', POPUP_MOTION)}
			>
				{/* Mounted only while open, so the request starts on open and is aborted on close. */}
				<CardPreviewBody card={card} />
			</HoverCardContent>
		</HoverCard>
	);
}

function CardPreviewBody({ card }: { card: DeckCard }) {
	const state = useCardPreview(card.scryfallId);
	const custom = useCustomCardImage(card);
	const image = custom.status === 'ready' ? { src: custom.url, srcSet: undefined } : getDeckCardImage(card);

	return (
		<div className="flex gap-3">
			{image.src ? (
				<img
					src={image.src}
					srcSet={image.srcSet}
					sizes="11rem"
					alt={card.name}
					width={488}
					height={680}
					decoding="async"
					className="aspect-63/88 w-44 shrink-0 self-start rounded-[4.75%/3.5%] bg-muted object-cover"
				/>
			) : (
				<div aria-hidden="true" className="aspect-63/88 w-44 shrink-0 self-start rounded-[4.75%/3.5%] bg-muted" />
			)}
			<div className="flex min-w-0 flex-1 flex-col gap-3" aria-live="polite" aria-busy={state.status === 'loading'}>
				{state.status === 'loading' && <PreviewSkeleton />}
				{state.status === 'error' && <p className="text-xs text-destructive">Could not load the card details.</p>}
				{state.status === 'not-found' && (
					<p className="text-xs text-muted-foreground">Scryfall no longer lists this card.</p>
				)}
				{state.status === 'success' && <PreviewDetails card={state.card} />}
				{card.customSubtypes !== undefined && (
					<p className="text-xs text-muted-foreground">
						Printed as: {getCustomTypeLine(card.card.type_line, card.customSubtypes)}
					</p>
				)}
			</div>
		</div>
	);
}

function PreviewSkeleton() {
	return (
		<>
			<span className="sr-only">Loading card details</span>
			<Skeleton className="h-5 w-3/4" />
			<Skeleton className="h-4 w-1/2" />
			<Skeleton className="h-16 w-full" />
			<Skeleton className="h-3 w-2/5" />
		</>
	);
}

function PreviewDetails({ card }: { card: ScryfallCard }) {
	const faces = getCardFaces(card);
	const printing = [card.set_name, card.set && `(${card.set.toUpperCase()})`, card.collector_number && `#${card.collector_number}`]
		.filter(Boolean)
		.join(' ');

	return (
		<>
			{faces.map((face, index) => (
				<div key={face.name} className="flex flex-col gap-3">
					{index > 0 && <Separator />}
					<FaceDetails face={face} />
				</div>
			))}
			{printing && <p className="text-xs text-muted-foreground">{printing}</p>}
		</>
	);
}

function FaceDetails({ face }: { face: CardFaceView }) {
	const stats = getStats(face);

	return (
		<section className="flex flex-col gap-1.5">
			<div className="flex items-start justify-between gap-2">
				<h3 className="font-medium">{face.name}</h3>
				{face.manaCost && (
					<p className="shrink-0">
						<span className="sr-only">Mana cost: </span>
						<SymbolText text={face.manaCost} />
					</p>
				)}
			</div>
			{face.typeLine && <p className="text-xs text-muted-foreground">{face.typeLine}</p>}
			{face.oracleText && <RulesText text={face.oracleText} className="text-sm/relaxed" />}
			{stats && (
				<p className="self-end font-semibold tabular-nums">
					<span className="sr-only">{stats.label}: </span>
					{stats.value}
				</p>
			)}
			{face.artist && <p className="text-xs text-muted-foreground">Illustrated by {face.artist}</p>}
		</section>
	);
}
