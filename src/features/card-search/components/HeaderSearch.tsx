import { useState } from 'react';
import { cn } from '@/shared/lib/utils';
import { toExactNameQuery } from '../autocomplete';
import { SEARCH_PATH, buildSearchHref } from '../search-url';
import { CardAutocomplete } from './CardAutocomplete';

interface HeaderSearchProps {
	className?: string;
}

// Progressive enhancement: the server renders a plain GET form that works without JavaScript;
// once hydrated (client:idle) the field also suggests card names.
export function HeaderSearch({ className }: HeaderSearchProps) {
	const [text, setText] = useState('');

	return (
		<form action={SEARCH_PATH} method="get" role="search" className={cn('w-full max-w-xs', className)}>
			<label htmlFor="header-search-input" className="sr-only">
				Search cards
			</label>
			<CardAutocomplete
				id="header-search-input"
				name="q"
				value={text}
				onValueChange={setText}
				onSelect={(name) => window.location.assign(buildSearchHref({ query: toExactNameQuery(name), page: 1 }))}
				placeholder="Search cards"
				required
			/>
		</form>
	);
}
