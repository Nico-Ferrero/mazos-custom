import { useMemo, useState } from 'react';
import type { ScryfallSet } from '@/core/api/scryfall.types';
import { cn } from '@/shared/lib/utils';
import { Button } from '@/shared/ui/button';
import { Combobox, ComboboxContent, ComboboxEmpty, ComboboxInput, ComboboxItem, ComboboxList } from '@/shared/ui/combobox';
import { Field, FieldDescription, FieldLabel } from '@/shared/ui/field';
import { filterSets, findSet } from '../sets';
import { useSets } from '../use-sets';
import { SetIcon } from './SetIcon';

const NO_SETS: ScryfallSet[] = [];
const POPUP_MOTION = 'motion-reduce:zoom-in-100 motion-reduce:zoom-out-100 motion-reduce:slide-in-from-top-0';

// Stand-in for a set picked from the URL before the list has loaded (or that the list lacks):
// the filter still applies and the field shows its code.
function placeholderSet(code: string): ScryfallSet {
	return { code, name: code.toUpperCase(), set_type: '', icon_svg_uri: '', card_count: 0, digital: false };
}

interface SetFilterProps {
	value: string | null;
	onChange: (code: string | null) => void;
}

export function SetFilter({ value, onChange }: SetFilterProps) {
	const { state, retry } = useSets();
	const sets = state.status === 'success' ? state.sets : NO_SETS;
	// Only text the user typed filters the list; showing the selected name must not.
	const [query, setQuery] = useState('');
	const selected = value ? (findSet(sets, value) ?? placeholderSet(value)) : null;
	const { items, total } = useMemo(() => filterSets(sets, query), [sets, query]);
	const isError = state.status === 'error';

	return (
		<Field className="w-auto">
			<FieldLabel htmlFor="set-filter">Expansion</FieldLabel>
			<Combobox<ScryfallSet>
				items={sets}
				filteredItems={items}
				value={selected}
				onValueChange={(next) => onChange(next?.code ?? null)}
				onInputValueChange={(text, details) => {
					if (details.reason === 'input-change') setQuery(text);
				}}
				onOpenChange={(open, details) => {
					if (open && details.reason !== 'input-change') setQuery('');
				}}
				itemToStringLabel={(set) => set.name}
				isItemEqualToValue={(item, current) => item.code === current.code}
				disabled={isError}
				autoHighlight
			>
				<ComboboxInput
					id="set-filter"
					placeholder={isError ? 'Unavailable' : 'Any expansion'}
					showClear={selected !== null}
					disabled={isError}
					aria-describedby={isError ? 'set-filter-error' : undefined}
					className="w-60"
				/>
				<ComboboxContent className={cn(POPUP_MOTION, 'w-80')}>
					<ComboboxEmpty>{state.status === 'loading' ? 'Loading expansions…' : 'No expansions found.'}</ComboboxEmpty>
					<ComboboxList>
						{(set: ScryfallSet) => (
							<ComboboxItem key={set.code} value={set}>
								{set.icon_svg_uri ? (
									<SetIcon src={set.icon_svg_uri} />
								) : (
									<span className="size-4 shrink-0" />
								)}
								<span className="min-w-0 flex-1 truncate">{set.name}</span>
								<span className="shrink-0 font-mono text-xs text-muted-foreground uppercase">{set.code}</span>
							</ComboboxItem>
						)}
					</ComboboxList>
					{total > items.length && (
						<p className="border-t px-3 py-2 text-xs text-muted-foreground">
							Showing {items.length} of {total}. Keep typing to narrow it down.
						</p>
					)}
				</ComboboxContent>
			</Combobox>
			{isError && (
				<FieldDescription id="set-filter-error">
					Expansions could not load; search still works.{' '}
					<Button type="button" variant="link" className="h-auto p-0 text-xs" onClick={retry}>
						Try again
					</Button>
				</FieldDescription>
			)}
		</Field>
	);
}
