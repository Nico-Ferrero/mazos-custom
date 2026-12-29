import type { MouseEvent } from 'react';
import { cn } from '@/shared/lib/utils';
import {
	Pagination,
	PaginationContent,
	PaginationEllipsis,
	PaginationItem,
	PaginationLink,
	PaginationNext,
	PaginationPrevious,
} from '@/shared/ui/pagination';
import { getPageItems } from '../paging';
import { buildSearchHref, type SearchUrlState } from '../search-url';

interface SearchPaginationProps {
	search: SearchUrlState;
	totalPages: number;
	onPageChange: (page: number) => void;
	// Accessible name; each pagination on the page needs its own.
	label: string;
	// Smaller variant for above the grid: page numbers only show from `md` up.
	compact?: boolean;
	className?: string;
}

// Plain left clicks navigate client-side; modified clicks (new tab, etc.) keep the real href,
// which also works without JavaScript.
function isPlainClick(event: MouseEvent<HTMLAnchorElement>): boolean {
	return event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
}

export function SearchPagination({ search, totalPages, onPageChange, label, compact = false, className }: SearchPaginationProps) {
	const { page } = search;
	if (totalPages <= 1) return null;
	const hasPrevious = page > 1;
	const hasNext = page < totalPages;

	function handleClick(event: MouseEvent<HTMLAnchorElement>, target: number, enabled: boolean) {
		if (!enabled) {
			event.preventDefault();
			return;
		}
		if (!isPlainClick(event)) return;
		event.preventDefault();
		onPageChange(target);
	}

	const hrefFor = (target: number) => buildSearchHref({ ...search, page: target });

	return (
		<Pagination aria-label={label} className={className}>
			<PaginationContent className="flex-wrap justify-center">
				<PaginationItem>
					<PaginationPrevious
						href={hrefFor(Math.max(1, page - 1))}
						aria-disabled={!hasPrevious}
						tabIndex={hasPrevious ? undefined : -1}
						className={cn(!hasPrevious && 'pointer-events-none opacity-50')}
						onClick={(event) => handleClick(event, page - 1, hasPrevious)}
					/>
				</PaginationItem>
				{getPageItems(page, totalPages).map((item, index) =>
					item === 'ellipsis' ? (
						<PaginationItem key={`ellipsis-${index}`} className={cn(compact && 'hidden md:block')}>
							<PaginationEllipsis />
						</PaginationItem>
					) : (
						<PaginationItem key={item} className={cn(compact && item !== page && 'hidden md:block')}>
							<PaginationLink
								href={hrefFor(item)}
								isActive={item === page}
								aria-label={item === page ? `Page ${item}, current page` : `Go to page ${item}`}
								className="tabular-nums"
								onClick={(event) => handleClick(event, item, item !== page)}
							>
								{item}
							</PaginationLink>
						</PaginationItem>
					),
				)}
				<PaginationItem>
					<PaginationNext
						href={hrefFor(Math.min(totalPages, page + 1))}
						aria-disabled={!hasNext}
						tabIndex={hasNext ? undefined : -1}
						className={cn(!hasNext && 'pointer-events-none opacity-50')}
						onClick={(event) => handleClick(event, page + 1, hasNext)}
					/>
				</PaginationItem>
			</PaginationContent>
		</Pagination>
	);
}
