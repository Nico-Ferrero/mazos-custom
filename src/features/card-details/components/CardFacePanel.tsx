import { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/shared/ui/card';
import type { CardFaceView } from '../card-details';
import { RulesText, SymbolText } from './SymbolText';

interface CardFacePanelProps {
	face: CardFaceView;
	// Single-faced cards already show their name in the page heading.
	showName: boolean;
}

export function CardFacePanel({ face, showName }: CardFacePanelProps) {
	const title = showName ? face.name : face.typeLine;
	const description = showName ? face.typeLine : undefined;
	const stats = getStats(face);

	return (
		<Card>
			<CardHeader>
				{title && <CardTitle>{title}</CardTitle>}
				{description && <CardDescription>{description}</CardDescription>}
				{face.manaCost && (
					<CardAction>
						<span className="sr-only">Mana cost: </span>
						<SymbolText text={face.manaCost} className="text-base" />
					</CardAction>
				)}
			</CardHeader>

			{(face.oracleText || face.flavorText || stats) && (
				<CardContent className="flex flex-col gap-3 text-base/relaxed">
					{face.oracleText && <RulesText text={face.oracleText} />}
					{face.flavorText && <p className="text-muted-foreground italic">{face.flavorText}</p>}
					{stats && (
						<p className="self-end font-heading font-semibold tabular-nums">
							<span className="sr-only">{stats.label}: </span>
							{stats.value}
						</p>
					)}
				</CardContent>
			)}

			{face.artist && (
				<CardFooter className="text-muted-foreground">Illustrated by {face.artist}</CardFooter>
			)}
		</Card>
	);
}

export function getStats(face: CardFaceView): { label: string; value: string } | undefined {
	if (face.power !== undefined && face.toughness !== undefined) {
		return { label: 'Power and toughness', value: `${face.power}/${face.toughness}` };
	}
	if (face.loyalty !== undefined) return { label: 'Loyalty', value: `Loyalty ${face.loyalty}` };
	return undefined;
}
