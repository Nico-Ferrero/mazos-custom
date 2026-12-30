import { withBase } from '@/shared/lib/paths';
import { CircleAlertIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import type { ScryfallCard } from '@/core/api/scryfall.types';
import { usePrefersReducedMotion } from '@/shared/hooks/use-prefers-reduced-motion';
import { cn } from '@/shared/lib/utils';
import { Alert, AlertAction, AlertDescription, AlertTitle } from '@/shared/ui/alert';
import { Button } from '@/shared/ui/button';
import {
	Carousel,
	CarouselContent,
	CarouselItem,
	CarouselNext,
	CarouselPrevious,
	useCarousel,
} from '@/shared/ui/carousel';
import { Skeleton } from '@/shared/ui/skeleton';
import { getPrintStartIndex, getPrintThumbnailSrcSet, getPrintThumbnailUrl } from '../card-details';
import type { PrintsState } from '../use-card-details';

// Slides per view follow the section width, not the viewport: 2, then 4, then 6.
const SLIDE_CLASSES = 'basis-1/2 @md:basis-1/4 @3xl:basis-1/6';
const THUMB_CLASSES = 'aspect-[488/680] w-full rounded-[4.75%/3.5%]';
const THUMB_SIZES = '(min-width: 64rem) 10rem, (min-width: 40rem) 25vw, 50vw';
// Embla's default scroll duration is 25; a near-zero value jumps for reduced motion.
const REDUCED_MOTION_DURATION = 1;

interface CardPrintingsProps {
	state: PrintsState;
	currentId: string;
	onRetry: () => void;
}

export function CardPrintings({ state, currentId, onRetry }: CardPrintingsProps) {
	// A card with a single printing has nothing to browse.
	if (state.status === 'success' && state.prints.length <= 1) return null;

	const heading = (
		<h2 id="printings-heading" className="font-heading text-xl font-semibold">
			Other printings
		</h2>
	);

	return (
		// Not a landmark of its own: the carousel inside is already the "Other printings" region.
		<div aria-busy={state.status === 'loading'} className="@container flex flex-col gap-4">
			{state.status === 'success' ? (
				<PrintingsCarousel prints={state.prints} currentId={currentId} heading={heading} />
			) : (
				heading
			)}

			{(state.status === 'idle' || state.status === 'loading') && (
				<div className="flex gap-4 overflow-clip" aria-hidden="true">
					{Array.from({ length: 6 }, (_, index) => (
						<div key={index} className={cn('flex shrink-0 flex-col gap-1.5', SLIDE_CLASSES)}>
							<Skeleton className={THUMB_CLASSES} />
							<Skeleton className="h-4 w-3/4" />
						</div>
					))}
				</div>
			)}

			{state.status === 'error' && (
				<Alert variant="destructive">
					<CircleAlertIcon />
					<AlertTitle>Could not load other printings</AlertTitle>
					<AlertDescription>Scryfall did not respond. Check your connection and try again.</AlertDescription>
					<AlertAction>
						<Button variant="outline" size="sm" onClick={onRetry}>
							Try again
						</Button>
					</AlertAction>
				</Alert>
			)}
		</div>
	);
}

interface PrintingsCarouselProps {
	prints: ScryfallCard[];
	currentId: string;
	heading: ReactNode;
}

function PrintingsCarousel({ prints, currentId, heading }: PrintingsCarouselProps) {
	const reduceMotion = usePrefersReducedMotion();

	return (
		<Carousel
			aria-labelledby="printings-heading"
			opts={{
				align: 'start',
				containScroll: 'trimSnaps',
				// Free momentum scrolling: the strip glides and stops where the drag ends, no snapping.
				dragFree: true,
				startIndex: getPrintStartIndex(prints, currentId),
				...(reduceMotion && { duration: REDUCED_MOTION_DURATION }),
			}}
			className="flex flex-col gap-4"
		>
			<div className="flex items-center justify-between gap-4">
				{heading}
				<CarouselArrows />
			</div>
			{/* Room for the ring around the current printing, which the viewport would clip. */}
			<CarouselContent className="p-1">
				{prints.map((print) => (
					<CarouselItem key={print.id} className={SLIDE_CLASSES}>
						<PrintThumbnail print={print} isCurrent={print.id === currentId} />
					</CarouselItem>
				))}
			</CarouselContent>
		</Carousel>
	);
}

// Arrows only when there is somewhere to scroll; drag, swipe and arrow keys always work.
function CarouselArrows() {
	const { canScrollPrev, canScrollNext } = useCarousel();
	if (!canScrollPrev && !canScrollNext) return null;

	return (
		<div className="flex gap-2">
			<CarouselPrevious className="static" aria-label="Previous printings" />
			<CarouselNext className="static" aria-label="Next printings" />
		</div>
	);
}

function PrintThumbnail({ print, isCurrent }: { print: ScryfallCard; isCurrent: boolean }) {
	const imageUrl = getPrintThumbnailUrl(print);
	const year = print.released_at?.slice(0, 4);
	const label = [print.set_name, year].filter(Boolean).join(' · ');

	return (
		<a
			href={withBase(`/card?id=${encodeURIComponent(print.id)}`)}
			aria-current={isCurrent ? 'page' : undefined}
			draggable={false}
			className="group flex flex-col gap-1.5 rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
		>
			{imageUrl ? (
				<img
					src={imageUrl}
					srcSet={getPrintThumbnailSrcSet(print)}
					sizes={THUMB_SIZES}
					alt={`${print.name}, ${label}`}
					width={146}
					height={204}
					loading="lazy"
					decoding="async"
					draggable={false}
					className={cn(THUMB_CLASSES, 'bg-muted object-cover', isCurrent && 'ring-2 ring-primary ring-offset-2 ring-offset-background')}
				/>
			) : (
				<span
					className={cn(
						THUMB_CLASSES,
						'flex items-center justify-center bg-muted p-2 text-center text-xs text-muted-foreground',
						isCurrent && 'ring-2 ring-primary ring-offset-2 ring-offset-background',
					)}
				>
					{label}
				</span>
			)}
			<span className={cn('truncate text-xs', isCurrent ? 'font-medium text-foreground' : 'text-muted-foreground')} title={label}>
				{isCurrent && <span className="sr-only">Current printing: </span>}
				{label}
			</span>
		</a>
	);
}
