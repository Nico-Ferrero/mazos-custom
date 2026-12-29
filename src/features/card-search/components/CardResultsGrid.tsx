import { withBase } from '@/shared/lib/paths';
import type { ScryfallCard } from '@/core/api/scryfall.types';
import { cn } from '@/shared/lib/utils';
import { Skeleton } from '@/shared/ui/skeleton';
import { getCardImageUrl } from '../search-cards';

const GRID_CLASSES = 'grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6';
// Real Magic cards are 63x88 mm with ~3 mm corners.
const CARD_SHAPE_CLASSES = 'aspect-[488/680] w-full rounded-[4.75%/3.5%]';

interface CardResultsGridProps {
	cards: ScryfallCard[];
}

export function CardResultsGrid({ cards }: CardResultsGridProps) {
	return (
		<ul className={GRID_CLASSES}>
			{cards.map((card) => {
				const imageUrl = getCardImageUrl(card);
				return (
					<li key={card.id}>
						<a
							href={withBase(`/card?id=${encodeURIComponent(card.id)}`)}
							className="block rounded-[4.75%/3.5%] transition-transform duration-150 ease-out outline-none focus-visible:ring-3 focus-visible:ring-ring/50 motion-safe:hover:-translate-y-1"
						>
							{imageUrl ? (
								<img
									src={imageUrl}
									alt={card.name}
									width={488}
									height={680}
									loading="lazy"
									decoding="async"
									className={cn(CARD_SHAPE_CLASSES, 'bg-muted object-cover')}
								/>
							) : (
								<span
									className={cn(
										CARD_SHAPE_CLASSES,
										'flex items-center justify-center bg-muted p-3 text-center text-sm text-muted-foreground',
									)}
								>
									{card.name}
								</span>
							)}
						</a>
					</li>
				);
			})}
		</ul>
	);
}

export function CardResultsGridSkeleton({ count = 10 }: { count?: number }) {
	return (
		<ul className={GRID_CLASSES} aria-hidden="true">
			{Array.from({ length: count }, (_, index) => (
				<li key={index}>
					<Skeleton className={CARD_SHAPE_CLASSES} />
				</li>
			))}
		</ul>
	);
}
