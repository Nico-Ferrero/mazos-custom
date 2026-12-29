import { CircleAlertIcon, SearchIcon, SearchXIcon } from 'lucide-react';
import { useCallback, useRef } from 'react';
import { usePrefersReducedMotion } from '@/shared/hooks/use-prefers-reduced-motion';
import { Alert, AlertAction, AlertDescription, AlertTitle } from '@/shared/ui/alert';
import { Button } from '@/shared/ui/button';
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/shared/ui/empty';
import { toExactNameQuery } from '../autocomplete';
import { getShownRange, getTotalUiPages } from '../paging';
import type { CardSearchResult } from '../search-cards';
import { buildScryfallQuery } from '../search-query';
import { SEARCH_PATH, type SearchUrlState } from '../search-url';
import { useCardSearch } from '../use-card-search';
import { CardAutocomplete } from './CardAutocomplete';
import { CardResultsGrid, CardResultsGridSkeleton } from './CardResultsGrid';
import { SearchPagination } from './SearchPagination';
import { SearchToolbar } from './SearchToolbar';

const numberFormat = new Intl.NumberFormat('en');

export function CardSearch() {
	const { input, setInput, search, state, submit, updateOptions, applySuggestion, goToPage, retry } = useCardSearch();
	const resultsRef = useRef<HTMLElement>(null);
	const reducedMotion = usePrefersReducedMotion();

	// Bring the top of the results back into view, e.g. after using the pagination below the grid.
	const changePage = useCallback(
		(page: number) => {
			goToPage(page);
			resultsRef.current?.scrollIntoView({ behavior: reducedMotion ? 'instant' : 'smooth', block: 'start' });
		},
		[goToPage, reducedMotion],
	);

	return (
		<div className="flex flex-col gap-6">
			<form
				role="search"
				action={SEARCH_PATH}
				method="get"
				className="flex flex-col gap-4"
				onSubmit={(event) => {
					event.preventDefault();
					submit();
				}}
			>
				<label htmlFor="card-search-input" className="sr-only">
					Search cards
				</label>
				<CardAutocomplete
					id="card-search-input"
					name="q"
					value={input}
					onValueChange={setInput}
					onSelect={(name) => applySuggestion(toExactNameQuery(name))}
					placeholder="Search cards by name or Scryfall syntax"
					aria-describedby="card-search-hint"
					className="h-10"
				/>
				<p id="card-search-hint" className="text-sm text-muted-foreground">
					Combine filters like <code className="font-mono text-foreground">t:goblin c:red</code> or{' '}
					<code className="font-mono text-foreground">o:"draw a card" mv&lt;=2</code>.{' '}
					<a
						href="https://scryfall.com/docs/syntax"
						target="_blank"
						rel="noreferrer"
						className="underline underline-offset-4 hover:text-foreground"
					>
						See the full syntax
					</a>
					.
				</p>
				<SearchToolbar search={search} onChange={updateOptions} />
			</form>

			<section
				ref={resultsRef}
				aria-live="polite"
				aria-busy={state.status === 'loading'}
				aria-label="Search results"
				className="flex scroll-mt-6 flex-col gap-6"
			>
				{state.status === 'idle' && (
					<Empty>
						<EmptyHeader>
							<EmptyMedia variant="icon">
								<SearchIcon />
							</EmptyMedia>
							<EmptyTitle>Search the card catalog</EmptyTitle>
							<EmptyDescription>
								Type a card name or a Scryfall query, or pick a filter, to see matching cards.
							</EmptyDescription>
						</EmptyHeader>
					</Empty>
				)}

				{state.status === 'loading' && (
					<>
						<p className="sr-only">Loading cards</p>
						<CardResultsGridSkeleton />
					</>
				)}

				{state.status === 'error' && (
					<Alert variant="destructive">
						<CircleAlertIcon />
						<AlertTitle>Could not load cards</AlertTitle>
						<AlertDescription>{state.message}</AlertDescription>
						<AlertAction>
							<Button variant="outline" size="sm" onClick={retry}>
								Try again
							</Button>
						</AlertAction>
					</Alert>
				)}

				{state.status === 'success' && state.result.cards.length === 0 && (
					<Empty>
						<EmptyHeader>
							<EmptyMedia variant="icon">
								<SearchXIcon />
							</EmptyMedia>
							<EmptyTitle>No cards found</EmptyTitle>
							<EmptyDescription>
								No cards match "{buildScryfallQuery(search.query, search.filters)}". Try a broader search.
							</EmptyDescription>
						</EmptyHeader>
						{state.suggestion && (
							<EmptyContent>
								<p className="text-sm text-muted-foreground">
									Did you mean{' '}
									<Button
										type="button"
										variant="link"
										className="h-auto p-0"
										onClick={() => applySuggestion(state.suggestion ?? '')}
									>
										{state.suggestion}
									</Button>
									?
								</p>
							</EmptyContent>
						)}
					</Empty>
				)}

				{state.status === 'success' && state.result.cards.length > 0 && (
					<SearchResults result={state.result} search={search} onPageChange={changePage} />
				)}
			</section>
		</div>
	);
}

interface SearchResultsProps {
	result: CardSearchResult;
	search: SearchUrlState;
	onPageChange: (page: number) => void;
}

function SearchResults({ result, search, onPageChange }: SearchResultsProps) {
	const totalPages = getTotalUiPages(result.totalCards);
	const { from, to } = getShownRange(search.page, result.totalCards);
	const total = numberFormat.format(result.totalCards);

	return (
		<>
			<div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
				<p className="text-sm text-muted-foreground tabular-nums">
					{totalPages > 1
						? `Showing ${numberFormat.format(from)}–${numberFormat.format(to)} of ${total} cards`
						: `${total} ${result.totalCards === 1 ? 'card' : 'cards'}`}
				</p>
				<SearchPagination
					search={search}
					totalPages={totalPages}
					onPageChange={onPageChange}
					label="Results pages, top"
					compact
					className="mx-0 w-auto"
				/>
			</div>

			<CardResultsGrid cards={result.cards} />

			<SearchPagination search={search} totalPages={totalPages} onPageChange={onPageChange} label="Results pages" />
		</>
	);
}
