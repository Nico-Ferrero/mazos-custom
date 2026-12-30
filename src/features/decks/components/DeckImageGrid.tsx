import { PencilIcon } from 'lucide-react';
import { memo, useEffect, useRef } from 'react';
import { getCardEditorHref } from '@/features/card-custom/customization';
import { isCustomizable } from '@/features/card-custom/card-styles';
import { useCustomCardImage } from '@/features/card-custom/use-custom-card-image';
import { withBase } from '@/shared/lib/paths';
import { usePrefersReducedMotion } from '@/shared/hooks/use-prefers-reduced-motion';
import { cn } from '@/shared/lib/utils';
import { Badge } from '@/shared/ui/badge';
import { Button } from '@/shared/ui/button';
import type { DeckDensity } from '../deck-density';
import type { DeckImageTile } from '../deck-images';

interface DeckImageGridProps {
	deckId: string;
	tiles: DeckImageTile[];
	highlightedKey: string | null;
	onHighlight: (key: string | null) => void;
	density?: DeckDensity;
	className?: string;
}

// Column width and the matching rendered tile width (the panel is at most ~50rem wide).
const TILE_LAYOUT: Record<DeckDensity, { grid: string; sizes: string }> = {
	comfortable: {
		grid: 'grid-cols-[repeat(auto-fill,minmax(8rem,1fr))] gap-2',
		sizes: '(min-width: 64rem) 10rem, (min-width: 40rem) 25vw, 45vw',
	},
	compact: {
		grid: 'grid-cols-[repeat(auto-fill,minmax(5.5rem,1fr))] gap-1.5',
		sizes: '(min-width: 64rem) 7rem, (min-width: 40rem) 18vw, 30vw',
	},
};

// Every card of the deck as an image. On large screens it is its own scroll area, which
// follows the card hovered in the list so its image is always in view.
export function DeckImageGrid({
	deckId,
	tiles,
	highlightedKey,
	onHighlight,
	density = 'comfortable',
	className,
}: DeckImageGridProps) {
	const panelRef = useRef<HTMLDivElement>(null);
	const reduceMotion = usePrefersReducedMotion();
	const layout = TILE_LAYOUT[density];

	useEffect(() => {
		const panel = panelRef.current;
		if (!panel || !highlightedKey) return;
		// Only when the panel scrolls on its own (large screens); never scroll the page from here.
		if (panel.scrollHeight <= panel.clientHeight) return;
		const tile = panel.querySelector<HTMLElement>(`[data-tile-key="${CSS.escape(highlightedKey)}"]`);
		if (!tile) return;
		const panelBox = panel.getBoundingClientRect();
		const tileBox = tile.getBoundingClientRect();
		if (tileBox.top >= panelBox.top && tileBox.bottom <= panelBox.bottom) return;
		const offset = tileBox.top < panelBox.top ? tileBox.top - panelBox.top : tileBox.bottom - panelBox.bottom;
		panel.scrollBy({ top: offset, behavior: reduceMotion ? 'auto' : 'smooth' });
	}, [highlightedKey, reduceMotion]);

	return (
		<div ref={panelRef} className={className}>
			<ul aria-label="Card images" className={cn('grid p-1', layout.grid)}>
				{tiles.map((tile) => (
					<ImageTile
						key={tile.key}
						deckId={deckId}
						tile={tile}
						sizes={layout.sizes}
						highlighted={tile.key === highlightedKey}
						onHighlight={onHighlight}
					/>
				))}
			</ul>
		</div>
	);
}

interface ImageTileProps {
	deckId: string;
	tile: DeckImageTile;
	sizes: string;
	highlighted: boolean;
	onHighlight: (key: string | null) => void;
}

// Memoized so a hover change re-renders only the two tiles whose highlight changed.
const ImageTile = memo(function ImageTile({ deckId, tile, sizes, highlighted, onHighlight }: ImageTileProps) {
	// Customized cards are rendered client-side; the original shows until the render is ready.
	const custom = useCustomCardImage(tile.card);
	const customizable = isCustomizable(tile.card.card);
	const image = custom.status === 'ready' ? { src: custom.url, srcSet: undefined } : tile;
	return (
		<li data-tile-key={tile.key} className="group/tile relative">
			<a
				href={withBase(`/card?id=${encodeURIComponent(tile.scryfallId)}`)}
				onMouseEnter={() => onHighlight(tile.key)}
				onMouseLeave={() => onHighlight(null)}
				onFocus={() => onHighlight(tile.key)}
				onBlur={() => onHighlight(null)}
				data-highlighted={highlighted || undefined}
				className={cn(
					'block aspect-63/88 overflow-hidden rounded-[4.75%/3.5%] bg-muted outline-none',
					'ring-offset-2 ring-offset-background motion-safe:transition-shadow motion-safe:duration-150',
					'focus-visible:ring-3 focus-visible:ring-ring/50 data-highlighted:ring-2 data-highlighted:ring-primary',
				)}
			>
				{image.src ? (
					<img
						src={image.src}
						srcSet={image.srcSet}
						sizes={sizes}
						alt={tile.name}
						width={488}
						height={680}
						loading="lazy"
						decoding="async"
						className="size-full object-cover"
					/>
				) : (
					<span className="flex size-full items-center justify-center p-2 text-center text-xs text-muted-foreground">
						{tile.name}
					</span>
				)}
			</a>
			{tile.quantity > 1 && (
				<Badge className="pointer-events-none absolute top-1.5 right-1.5 tabular-nums">
					<span className="sr-only">Quantity: </span>×{tile.quantity}
				</Badge>
			)}
			{customizable && (
				<Button
					variant="secondary"
					size="icon-sm"
					nativeButton={false}
					render={<a href={getCardEditorHref(deckId, tile.key)} />}
					aria-label={`Customize ${tile.name}`}
					title="Customize"
					className="absolute right-1.5 bottom-1.5 opacity-0 shadow-sm group-hover/tile:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100"
				>
					<PencilIcon />
				</Button>
			)}
		</li>
	);
});
