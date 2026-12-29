import { cn } from '@/shared/lib/utils';
import { getSymbolUrl, parseSymbolText } from '../card-symbols';

interface SymbolTextProps {
	text: string;
	className?: string;
}

// Renders Scryfall symbols ({T}, {2}{R}) as the official SVGs, sized to the surrounding text line.
export function SymbolText({ text, className }: SymbolTextProps) {
	return (
		<span className={className}>
			{parseSymbolText(text).map((segment, index) =>
				segment.type === 'text' ? (
					segment.value
				) : (
					<img
						key={index}
						src={getSymbolUrl(segment.code)}
						alt={segment.symbol}
						title={segment.symbol}
						width={16}
						height={16}
						loading="lazy"
						decoding="async"
						className="mx-px inline-block size-[1em] align-[-0.125em]"
					/>
				),
			)}
		</span>
	);
}

interface RulesTextProps {
	text: string;
	className?: string;
}

// Oracle text keeps one paragraph per line, like the printed card.
export function RulesText({ text, className }: RulesTextProps) {
	return (
		<div className={cn('flex flex-col gap-2', className)}>
			{text.split('\n').map((line, index) => (
				<p key={index}>
					<SymbolText text={line} />
				</p>
			))}
		</div>
	);
}
