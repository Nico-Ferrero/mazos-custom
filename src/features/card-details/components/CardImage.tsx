import { RefreshCwIcon } from 'lucide-react';
import { useState } from 'react';
import { cn } from '@/shared/lib/utils';
import { Button } from '@/shared/ui/button';
import type { CardFaceView } from '../card-details';

// Real Magic cards are 63x88 mm with ~3 mm corners.
export const CARD_SHAPE_CLASSES = 'aspect-[488/680] w-full rounded-[4.75%/3.5%]';

interface CardImageProps {
	faces: CardFaceView[];
}

interface FaceImage {
	name: string;
	imageUrl: string;
}

function hasImage(face: CardFaceView): face is CardFaceView & { imageUrl: string } {
	return Boolean(face.imageUrl);
}

// Double-faced cards flip in place. The rotation shows which side you are looking at;
// with reduced motion the faces crossfade instead.
export function CardImage({ faces }: CardImageProps) {
	const [flipped, setFlipped] = useState(false);
	const images: FaceImage[] = faces.filter(hasImage);
	// Split and adventure cards repeat the same image on every face: show it once.
	const uniqueImages = images.filter((image, index) => images.findIndex((other) => other.imageUrl === image.imageUrl) === index);
	const [front, back] = uniqueImages;

	if (!front) {
		return (
			<div className={cn(CARD_SHAPE_CLASSES, 'flex items-center justify-center bg-muted p-6 text-center text-muted-foreground')}>
				{faces[0]?.name}
			</div>
		);
	}

	if (!back) {
		return <FaceImg face={front} className={CARD_SHAPE_CLASSES} />;
	}

	return (
		<div className="flex flex-col items-center gap-3">
			<div className={cn(CARD_SHAPE_CLASSES, 'perspective-distant')}>
				<div
					data-flipped={flipped}
					className="group/flip relative size-full transform-3d motion-safe:transition-transform motion-safe:duration-300 motion-safe:ease-[cubic-bezier(0.77,0,0.175,1)] motion-safe:data-[flipped=true]:rotate-y-180"
				>
					<FaceImg
						face={front}
						aria-hidden={flipped}
						className={cn(
							CARD_SHAPE_CLASSES,
							'absolute inset-0 backface-hidden motion-reduce:transition-opacity motion-reduce:duration-200 motion-reduce:ease-out motion-reduce:group-data-[flipped=true]/flip:opacity-0',
						)}
					/>
					<FaceImg
						face={back}
						priority="auto"
						aria-hidden={!flipped}
						className={cn(
							CARD_SHAPE_CLASSES,
							'absolute inset-0 backface-hidden motion-safe:rotate-y-180 motion-reduce:opacity-0 motion-reduce:transition-opacity motion-reduce:duration-200 motion-reduce:ease-out motion-reduce:group-data-[flipped=true]/flip:opacity-100',
						)}
					/>
				</div>
			</div>
			<Button variant="outline" onClick={() => setFlipped((value) => !value)} aria-pressed={flipped}>
				<RefreshCwIcon data-icon="inline-start" />
				Flip card
			</Button>
			<p className="sr-only" aria-live="polite">
				Showing {flipped ? back.name : front.name}
			</p>
		</div>
	);
}

interface FaceImgProps {
	face: FaceImage;
	className?: string;
	// Only the visible face competes for bandwidth with the page's first paint.
	priority?: 'high' | 'auto';
	'aria-hidden'?: boolean;
}

function FaceImg({ face, className, priority = 'high', 'aria-hidden': ariaHidden }: FaceImgProps) {
	return (
		<img
			src={face.imageUrl}
			alt={face.name}
			width={672}
			height={936}
			fetchPriority={priority}
			decoding="async"
			aria-hidden={ariaHidden}
			className={cn('bg-muted object-cover shadow-xl', className)}
		/>
	);
}
