import { ArrowLeftIcon } from 'lucide-react';
import { Fragment } from 'react';
import { cn } from '@/shared/lib/utils';
import {
	Breadcrumb,
	BreadcrumbItem,
	BreadcrumbLink,
	BreadcrumbList,
	BreadcrumbPage,
	BreadcrumbSeparator,
} from '@/shared/ui/breadcrumb';
import { Button } from '@/shared/ui/button';
import { Separator } from '@/shared/ui/separator';
import { Skeleton } from '@/shared/ui/skeleton';

interface TrailLink {
	label: string;
	href: string;
}

interface PageTrailProps {
	// The section this page belongs to, e.g. "My decks".
	parent: TrailLink;
	// Optional links between the parent and the current page, e.g. the deck a card belongs to.
	links?: TrailLink[];
	// Name of the current page; undefined while it is still loading.
	current: string | undefined;
	// Explicit way back, e.g. to the user's last search. Omitted when the parent link is enough.
	back?: TrailLink;
	className?: string;
}

// Compact "back link · breadcrumb" row shown above detail pages.
export function PageTrail({ parent, links = [], current, back, className }: PageTrailProps) {
	return (
		<div className={cn('flex flex-wrap items-center gap-x-3 gap-y-1', className)}>
			{back && (
				<>
					<Button variant="ghost" size="sm" className="-ml-2.5" nativeButton={false} render={<a href={back.href} />}>
						<ArrowLeftIcon data-icon="inline-start" />
						{back.label}
					</Button>
					<Separator orientation="vertical" className="my-1.5 hidden sm:block" />
				</>
			)}
			<Breadcrumb aria-label="Breadcrumb" className="min-w-0">
				<BreadcrumbList>
					<BreadcrumbItem>
						<BreadcrumbLink href={parent.href}>{parent.label}</BreadcrumbLink>
					</BreadcrumbItem>
					<BreadcrumbSeparator />
					{links.map((link) => (
						<Fragment key={link.href}>
							<BreadcrumbItem className="min-w-0">
								<BreadcrumbLink href={link.href} className="truncate">
									{link.label}
								</BreadcrumbLink>
							</BreadcrumbItem>
							<BreadcrumbSeparator />
						</Fragment>
					))}
					<BreadcrumbItem className="min-w-0">
						{current === undefined ? (
							<>
								<span className="sr-only">Loading</span>
								<Skeleton aria-hidden="true" className="h-4 w-32" />
							</>
						) : (
							<BreadcrumbPage className="truncate">{current}</BreadcrumbPage>
						)}
					</BreadcrumbItem>
				</BreadcrumbList>
			</Breadcrumb>
		</div>
	);
}
