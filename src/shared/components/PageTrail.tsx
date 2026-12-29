import { ArrowLeftIcon } from 'lucide-react';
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
	// Name of the current page; undefined while it is still loading.
	current: string | undefined;
	// Explicit way back, e.g. to the user's last search. Omitted when the parent link is enough.
	back?: TrailLink;
	className?: string;
}

// Compact "back link · breadcrumb" row shown above detail pages.
export function PageTrail({ parent, current, back, className }: PageTrailProps) {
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
