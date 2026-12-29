import { cn } from '@/shared/lib/utils';

interface SetIconProps {
	src: string;
	className?: string;
}

// Scryfall set icons are black SVGs; on the dark theme they are turned into a soft white.
// Decorative: the set name is always shown next to it.
export function SetIcon({ src, className }: SetIconProps) {
	return (
		<img
			src={src}
			alt=""
			width={16}
			height={16}
			loading="lazy"
			decoding="async"
			className={cn('size-4 shrink-0 brightness-0 invert opacity-80', className)}
		/>
	);
}
