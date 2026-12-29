import { Autocomplete } from '@base-ui/react/autocomplete';
import { SearchIcon } from 'lucide-react';
import { useState } from 'react';
import { cn } from '@/shared/lib/utils';
import { ComboboxContent, ComboboxGroup, ComboboxInput, ComboboxLabel, ComboboxList } from '@/shared/ui/combobox';
import { InputGroupAddon } from '@/shared/ui/input-group';
import { splitMatch } from '../autocomplete';
import { useAutocomplete } from '../use-autocomplete';

// Same look as the shadcn ComboboxItem. Autocomplete items keep no selection, so no check indicator.
const ITEM_CLASSES =
	'relative flex w-full cursor-default items-center gap-2 rounded-md py-1.5 pe-2 ps-2 text-sm outline-hidden select-none data-highlighted:bg-accent data-highlighted:text-accent-foreground';

// Popup motion: shadcn's fade + zoom from the trigger. Reduced motion keeps the fade, drops the movement.
const POPUP_MOTION = 'motion-reduce:zoom-in-100 motion-reduce:zoom-out-100 motion-reduce:slide-in-from-top-0';

interface CardAutocompleteProps {
	id: string;
	value: string;
	onValueChange: (value: string) => void;
	// Called with the exact card name picked from the list.
	onSelect: (name: string) => void;
	name?: string;
	placeholder?: string;
	required?: boolean;
	className?: string;
	'aria-describedby'?: string;
}

// Search field with live card name suggestions (Base UI Autocomplete: free text, suggestions optional).
// Enter with no highlighted suggestion submits the surrounding form as usual.
export function CardAutocomplete({
	id,
	value,
	onValueChange,
	onSelect,
	name,
	placeholder,
	required,
	className,
	'aria-describedby': describedBy,
}: CardAutocompleteProps) {
	const [open, setOpen] = useState(false);
	const suggestions = useAutocomplete(value, open);

	return (
		<Autocomplete.Root
			items={suggestions}
			filter={null}
			value={value}
			open={open && suggestions.length > 0}
			onOpenChange={setOpen}
			onValueChange={(next, details) => {
				if (details.reason === 'item-press') {
					setOpen(false);
					onSelect(next);
					return;
				}
				onValueChange(next);
				setOpen(true);
			}}
		>
			<ComboboxInput
				id={id}
				name={name}
				type="search"
				placeholder={placeholder}
				required={required}
				autoComplete="off"
				spellCheck={false}
				aria-describedby={describedBy}
				showTrigger={false}
				showClear
				// Hide the browser's native search "x": the shadcn clear button replaces it.
				className={cn('w-full [&_input::-webkit-search-cancel-button]:appearance-none', className)}
			>
				<InputGroupAddon>
					<SearchIcon />
				</InputGroupAddon>
			</ComboboxInput>
			<ComboboxContent className={POPUP_MOTION}>
				<ComboboxList>
					<ComboboxGroup>
						<ComboboxLabel>Card names</ComboboxLabel>
						{suggestions.map((suggestion) => (
							<Autocomplete.Item key={suggestion} value={suggestion} className={ITEM_CLASSES}>
								<SuggestionLabel name={suggestion} text={value} />
							</Autocomplete.Item>
						))}
					</ComboboxGroup>
				</ComboboxList>
			</ComboboxContent>
		</Autocomplete.Root>
	);
}

function SuggestionLabel({ name, text }: { name: string; text: string }) {
	const { before, match, after } = splitMatch(name, text);
	return (
		<span className="truncate">
			{before}
			{match && <mark className="bg-transparent font-semibold text-current">{match}</mark>}
			{after}
		</span>
	);
}
