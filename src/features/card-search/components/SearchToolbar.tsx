import { ArrowDownWideNarrowIcon, ArrowUpDownIcon, ArrowUpNarrowWideIcon, XIcon, type LucideIcon } from 'lucide-react';
import { Button } from '@/shared/ui/button';
import { Field, FieldContent, FieldDescription, FieldGroup, FieldLabel, FieldTitle } from '@/shared/ui/field';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@/shared/ui/select';
import { Switch } from '@/shared/ui/switch';
import { ToggleGroup, ToggleGroupItem } from '@/shared/ui/toggle-group';
import {
	COLOR_FILTERS,
	DEFAULT_SORT_DIRECTION,
	EMPTY_FILTERS,
	SORT_DIRECTIONS,
	hasActiveFilters,
	isOneOf,
	toggleColor,
	type CardTypeFilter,
	type ColorFilter,
	type RarityFilter,
	type SortDirection,
	type SortOrder,
} from '../search-query';
import type { SearchOptionsPatch } from '../use-card-search';
import type { SearchUrlState } from '../search-url';
import { SetFilter } from './SetFilter';

const COLOR_NAMES: Record<ColorFilter, string> = {
	W: 'White',
	U: 'Blue',
	B: 'Black',
	R: 'Red',
	G: 'Green',
	C: 'Colorless',
};

// Official mana symbols served by Scryfall.
function manaSymbolUrl(color: ColorFilter): string {
	return `https://svgs.scryfall.io/card-symbols/${color}.svg`;
}

const TYPE_ITEMS: { label: string; value: CardTypeFilter | null }[] = [
	{ label: 'Any type', value: null },
	{ label: 'Creature', value: 'creature' },
	{ label: 'Instant', value: 'instant' },
	{ label: 'Sorcery', value: 'sorcery' },
	{ label: 'Artifact', value: 'artifact' },
	{ label: 'Enchantment', value: 'enchantment' },
	{ label: 'Planeswalker', value: 'planeswalker' },
	{ label: 'Land', value: 'land' },
	{ label: 'Battle', value: 'battle' },
];

const RARITY_ITEMS: { label: string; value: RarityFilter | null }[] = [
	{ label: 'Any rarity', value: null },
	{ label: 'Common', value: 'common' },
	{ label: 'Uncommon', value: 'uncommon' },
	{ label: 'Rare', value: 'rare' },
	{ label: 'Mythic', value: 'mythic' },
];

// "Most popular" (EDHREC rank) is the relevance order.
const SORT_ITEMS: { label: string; value: SortOrder }[] = [
	{ label: 'Most popular', value: 'edhrec' },
	{ label: 'Name', value: 'name' },
	{ label: 'Newest', value: 'released' },
	{ label: 'Mana value', value: 'cmc' },
];

const DIRECTION_ITEMS: { label: string; value: SortDirection; icon: LucideIcon }[] = [
	{ label: 'Default direction', value: 'auto', icon: ArrowUpDownIcon },
	{ label: 'Ascending', value: 'asc', icon: ArrowUpNarrowWideIcon },
	{ label: 'Descending', value: 'desc', icon: ArrowDownWideNarrowIcon },
];

interface SearchToolbarProps {
	search: SearchUrlState;
	onChange: (patch: SearchOptionsPatch) => void;
}

export function SearchToolbar({ search, onChange }: SearchToolbarProps) {
	const { filters, sort, direction, unique } = search;
	const canClear = hasActiveFilters(filters) || direction !== DEFAULT_SORT_DIRECTION;

	return (
		<FieldGroup className="gap-4">
			<FieldGroup className="flex-row flex-wrap items-end gap-x-4 gap-y-3">
				<Field className="w-auto">
					<FieldTitle id="color-filter-label">Colors</FieldTitle>
					<ToggleGroup
						multiple
						variant="outline"
						spacing={1}
						aria-labelledby="color-filter-label"
						value={filters.colors}
						onValueChange={(next) => {
							const colors = next.filter((value) => isOneOf(COLOR_FILTERS, value));
							onChange({ filters: { ...filters, colors: toggleColor(filters.colors, colors) } });
						}}
					>
						{COLOR_FILTERS.map((color) => (
							<ToggleGroupItem key={color} value={color} aria-label={COLOR_NAMES[color]} className="px-1.5">
								<img src={manaSymbolUrl(color)} alt={COLOR_NAMES[color]} width={20} height={20} className="size-5" />
							</ToggleGroupItem>
						))}
					</ToggleGroup>
				</Field>

				<Field className="w-auto">
					<FieldLabel htmlFor="type-filter">Type</FieldLabel>
					<Select
						items={TYPE_ITEMS}
						value={filters.type}
						onValueChange={(type) => onChange({ filters: { ...filters, type } })}
					>
						<SelectTrigger id="type-filter" className="min-w-36">
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							<SelectGroup>
								{TYPE_ITEMS.map((item) => (
									<SelectItem key={item.label} value={item.value}>
										{item.label}
									</SelectItem>
								))}
							</SelectGroup>
						</SelectContent>
					</Select>
				</Field>

				<Field className="w-auto">
					<FieldLabel htmlFor="rarity-filter">Rarity</FieldLabel>
					<Select
						items={RARITY_ITEMS}
						value={filters.rarity}
						onValueChange={(rarity) => onChange({ filters: { ...filters, rarity } })}
					>
						<SelectTrigger id="rarity-filter" className="min-w-32">
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							<SelectGroup>
								{RARITY_ITEMS.map((item) => (
									<SelectItem key={item.label} value={item.value}>
										{item.label}
									</SelectItem>
								))}
							</SelectGroup>
						</SelectContent>
					</Select>
				</Field>

				<SetFilter value={filters.set} onChange={(set) => onChange({ filters: { ...filters, set } })} />

				<Field className="w-auto">
					<FieldLabel htmlFor="sort-order">Sort by</FieldLabel>
					<Select
						items={SORT_ITEMS}
						value={sort}
						onValueChange={(next) => {
							if (next) onChange({ sort: next });
						}}
					>
						<SelectTrigger id="sort-order" className="min-w-36">
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							<SelectGroup>
								{SORT_ITEMS.map((item) => (
									<SelectItem key={item.value} value={item.value}>
										{item.label}
									</SelectItem>
								))}
							</SelectGroup>
						</SelectContent>
					</Select>
				</Field>

				<Field className="w-auto">
					<FieldTitle id="sort-direction-label">Direction</FieldTitle>
					<ToggleGroup
						variant="outline"
						spacing={0}
						aria-labelledby="sort-direction-label"
						value={[direction]}
						onValueChange={(next) => {
							// Single choice: pressing the active item again keeps it selected.
							const picked = next.find((value) => isOneOf(SORT_DIRECTIONS, value));
							if (picked) onChange({ direction: picked });
						}}
					>
						{DIRECTION_ITEMS.map(({ label, value, icon: Icon }) => (
							<ToggleGroupItem key={value} value={value} aria-label={label} title={label}>
								<Icon />
							</ToggleGroupItem>
						))}
					</ToggleGroup>
				</Field>

				{canClear && (
					<Button
						type="button"
						variant="ghost"
						onClick={() => onChange({ filters: EMPTY_FILTERS, direction: DEFAULT_SORT_DIRECTION })}
					>
						<XIcon data-icon="inline-start" />
						Clear filters
					</Button>
				)}
			</FieldGroup>

			<Field orientation="horizontal">
				<Switch
					id="unique-art"
					checked={unique === 'art'}
					onCheckedChange={(checked) => onChange({ unique: checked ? 'art' : 'cards' })}
				/>
				<FieldContent>
					<FieldLabel htmlFor="unique-art">Show every artwork</FieldLabel>
					<FieldDescription>
						Lists each distinct illustration of a card instead of one result per card, useful for choosing the art
						to customize.
					</FieldDescription>
				</FieldContent>
			</Field>
		</FieldGroup>
	);
}
