import { CircleAlertIcon, DownloadIcon, ExternalLinkIcon, LayersIcon, PrinterIcon, RotateCcwIcon } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useCustomCardImage } from '@/features/card-custom/use-custom-card-image';
import { getDeck } from '@/features/decks/deck-repository';
import type { Deck } from '@/features/decks/deck.types';
import { PageTrail } from '@/shared/components/PageTrail';
import { withBase } from '@/shared/lib/paths';
import { Alert, AlertDescription, AlertTitle } from '@/shared/ui/alert';
import { Button } from '@/shared/ui/button';
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/shared/ui/empty';
import { Field, FieldContent, FieldDescription, FieldGroup, FieldLabel, FieldTitle } from '@/shared/ui/field';
import { Progress, ProgressLabel, ProgressValue } from '@/shared/ui/progress';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@/shared/ui/select';
import { Skeleton } from '@/shared/ui/skeleton';
import { Switch } from '@/shared/ui/switch';
import { ToggleGroup, ToggleGroupItem } from '@/shared/ui/toggle-group';
import { buildPrintPdf, type PdfImage } from '../build-pdf';
import { getImageJobs, getPdfFileName, type ImageFailure, type ImageJob } from '../print-jobs';
import { loadPrintImages } from '../print-images';
import { getCutMarks, getSheetLayout, PAPER_SIZES_MM, pageCount, paginate, type PaperSize } from '../print-layout';
import { buildPrintList, type PrintItem, type PrintQuality } from '../print-list';

type DeckState = { status: 'loading' } | { status: 'not-found' } | { status: 'error' } | { status: 'success'; deck: Deck };

type JobState =
	| { status: 'idle' }
	| { status: 'preparing'; done: number; total: number }
	| { status: 'building' }
	| { status: 'failed'; failures: ImageFailure[]; images: Map<string, PdfImage> }
	| { status: 'ready'; url: string; fileName: string; pages: number }
	| { status: 'error' };

const SITE_NAME = 'Mazos Custom';
const DECKS_LINK = { label: 'My decks', href: withBase('/decks') };
const PAPER_ITEMS: { label: string; value: PaperSize }[] = [
	{ label: PAPER_SIZES_MM.a4.label, value: 'a4' },
	{ label: PAPER_SIZES_MM.letter.label, value: 'letter' },
];
const GAP_MM = { none: 0, small: 1 } as const;

const deckHref = (deck: Deck) => withBase(`/deck?id=${encodeURIComponent(deck.id)}`);

// /deck/print?id=: lays a deck out nine cards per page and builds the PDF in the browser.
export function DeckPrint({ children }: { children?: ReactNode }) {
	const [state, setState] = useState<DeckState>({ status: 'loading' });

	useEffect(() => {
		const id = new URLSearchParams(window.location.search).get('id');
		if (!id) return setState({ status: 'not-found' });
		let active = true;
		getDeck(id)
			.then((deck) => {
				if (!active) return;
				setState(deck ? { status: 'success', deck } : { status: 'not-found' });
				if (deck) document.title = `Print ${deck.name} · ${SITE_NAME}`;
			})
			.catch(() => active && setState({ status: 'error' }));
		return () => {
			active = false;
		};
	}, []);

	const deck = state.status === 'success' ? state.deck : undefined;
	const trail = (
		<PageTrail
			parent={DECKS_LINK}
			links={deck ? [{ label: deck.name, href: deckHref(deck) }] : []}
			current={state.status === 'loading' ? undefined : 'Print'}
			back={deck ? { label: 'Back to deck', href: deckHref(deck) } : DECKS_LINK}
		/>
	);

	return (
		<div className="flex flex-col gap-6">
			{trail}
			{children}
			{state.status === 'loading' && (
				<div aria-busy="true" className="flex flex-col gap-3">
					<p className="sr-only">Loading deck</p>
					<Skeleton className="h-8 w-64" />
					<Skeleton className="h-48 w-full" />
				</div>
			)}
			{state.status === 'error' && (
				<Alert variant="destructive">
					<CircleAlertIcon />
					<AlertTitle>Could not open the deck</AlertTitle>
					<AlertDescription>This browser could not read its saved decks.</AlertDescription>
				</Alert>
			)}
			{state.status === 'not-found' && (
				<Empty>
					<EmptyHeader>
						<EmptyMedia variant="icon">
							<LayersIcon />
						</EmptyMedia>
						<EmptyTitle>Deck not found</EmptyTitle>
						<EmptyDescription>This deck does not exist in this browser. Decks are saved only on the device that made them.</EmptyDescription>
					</EmptyHeader>
					<EmptyContent>
						<Button render={<a href={DECKS_LINK.href} />} nativeButton={false}>
							Go to my decks
						</Button>
					</EmptyContent>
				</Empty>
			)}
			{deck && <PrintSheet deck={deck} />}
		</div>
	);
}

function PrintSheet({ deck }: { deck: Deck }) {
	const [paper, setPaper] = useState<PaperSize>('a4');
	const [spaced, setSpaced] = useState(false);
	const [cutMarks, setCutMarks] = useState(true);
	const [skipBasicLands, setSkipBasicLands] = useState(false);
	const [includeSideboard, setIncludeSideboard] = useState(false);
	const [quality, setQuality] = useState<PrintQuality>('standard');
	const [job, setJob] = useState<JobState>({ status: 'idle' });
	const abortRef = useRef<AbortController | null>(null);
	const urlRef = useRef<string | null>(null);

	const gapMm = spaced ? GAP_MM.small : GAP_MM.none;
	const items = useMemo(
		() => buildPrintList(deck.cards, { skipBasicLands, includeSideboard, quality }),
		[deck.cards, skipBasicLands, includeSideboard, quality],
	);
	const pages = pageCount(items.length);
	const optionsKey = `${paper}|${gapMm}|${cutMarks}|${skipBasicLands}|${includeSideboard}|${quality}`;

	const revokeUrl = () => {
		if (urlRef.current) URL.revokeObjectURL(urlRef.current);
		urlRef.current = null;
	};

	// Any option change makes the finished PDF stale; abort or drop it.
	useEffect(() => {
		abortRef.current?.abort();
		revokeUrl();
		setJob({ status: 'idle' });
	}, [optionsKey]);

	useEffect(
		() => () => {
			abortRef.current?.abort();
			revokeUrl();
		},
		[],
	);

	async function buildAndPublish(images: Map<string, PdfImage>, signal: AbortSignal) {
		setJob({ status: 'building' });
		try {
			const bytes = await buildPrintPdf({ cards: items, images, paper, gapMm, cutMarks, title: deck.name });
			if (signal.aborted) return;
			revokeUrl();
			const url = URL.createObjectURL(new Blob([bytes.slice()], { type: 'application/pdf' }));
			urlRef.current = url;
			setJob({ status: 'ready', url, fileName: getPdfFileName(deck.name), pages });
		} catch {
			if (!signal.aborted) setJob({ status: 'error' });
		}
	}

	async function prepare(jobs: ImageJob[], known: Map<string, PdfImage>, knownMissing: ImageFailure[]) {
		abortRef.current?.abort();
		const controller = new AbortController();
		abortRef.current = controller;
		revokeUrl();
		setJob({ status: 'preparing', done: 0, total: jobs.length });
		try {
			const { images, failures } = await loadPrintImages(jobs, {
				signal: controller.signal,
				onProgress: (done, total) => setJob({ status: 'preparing', done, total }),
			});
			const all = new Map([...known, ...images]);
			const allFailures = [...knownMissing, ...failures];
			if (allFailures.length > 0) return setJob({ status: 'failed', failures: allFailures, images: all });
			await buildAndPublish(all, controller.signal);
		} catch {
			// Aborted: cancel already reset the state.
		}
	}

	const generate = () => {
		const { jobs, missing } = getImageJobs(items);
		void prepare(jobs, new Map(), missing);
	};

	const retryFailed = (failed: Extract<JobState, { status: 'failed' }>) => {
		const failedKeys = new Set(failed.failures.map((failure) => failure.imageKey));
		const { jobs, missing } = getImageJobs(items);
		void prepare(
			jobs.filter((entry) => failedKeys.has(entry.imageKey)),
			failed.images,
			missing,
		);
	};

	const generateAnyway = (failed: Extract<JobState, { status: 'failed' }>) => {
		const controller = new AbortController();
		abortRef.current = controller;
		void buildAndPublish(failed.images, controller.signal);
	};

	const cancel = () => {
		abortRef.current?.abort();
		setJob({ status: 'idle' });
	};

	const busy = job.status === 'preparing' || job.status === 'building';

	return (
		<div className="grid gap-8 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
			<section aria-labelledby="print-options-heading" className="flex flex-col gap-6">
				<h2 id="print-options-heading" className="font-heading text-xl font-semibold">
					Options
				</h2>
				<FieldGroup className="gap-5">
					<Field className="w-auto">
						<FieldLabel htmlFor="paper-size">Paper size</FieldLabel>
						<Select items={PAPER_ITEMS} value={paper} onValueChange={(next) => next && setPaper(next)} disabled={busy}>
							<SelectTrigger id="paper-size" className="min-w-56">
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								<SelectGroup>
									{PAPER_ITEMS.map((item) => (
										<SelectItem key={item.value} value={item.value}>
											{item.label}
										</SelectItem>
									))}
								</SelectGroup>
							</SelectContent>
						</Select>
					</Field>

					<Field className="w-auto">
						<FieldTitle id="print-quality-label">Image quality</FieldTitle>
						<ToggleGroup
							variant="outline"
							aria-labelledby="print-quality-label"
							aria-describedby="print-quality-description"
							value={[quality]}
							disabled={busy}
							onValueChange={(next) => {
								const value = next[0];
								if (value === 'standard' || value === 'high') setQuality(value);
							}}
						>
							<ToggleGroupItem value="standard">Standard (JPEG)</ToggleGroupItem>
							<ToggleGroupItem value="high">High quality (PNG)</ToggleGroupItem>
						</ToggleGroup>
						<FieldDescription id="print-quality-description">
							Standard is about 270 dpi and much lighter; PNG is about 300 dpi but around 1 MB per card.
						</FieldDescription>
					</Field>

					<OptionSwitch id="cut-marks" label="Cut marks" checked={cutMarks} onChange={setCutMarks} disabled={busy}>
						Thin lines in the margins along every card edge.
					</OptionSwitch>
					<OptionSwitch id="card-gap" label="1 mm gap between cards" checked={spaced} onChange={setSpaced} disabled={busy}>
						Off keeps cards touching, so one cut separates two of them.
					</OptionSwitch>
					<OptionSwitch id="skip-basics" label="Skip basic lands" checked={skipBasicLands} onChange={setSkipBasicLands} disabled={busy}>
						Leave out Plains, Islands and the other basics you already own.
					</OptionSwitch>
					<OptionSwitch
						id="include-sideboard"
						label="Include sideboard"
						checked={includeSideboard}
						onChange={setIncludeSideboard}
						disabled={busy}
					>
						Commander and main deck are always printed.
					</OptionSwitch>
				</FieldGroup>

				<div className="flex flex-col gap-3 rounded-lg border p-4">
					<p className="font-medium" aria-live="polite">
						{items.length} {items.length === 1 ? 'card' : 'cards'} → {pages} {pages === 1 ? 'page' : 'pages'}
					</p>
					<p className="text-sm text-muted-foreground">Print at 100% scale (no "fit to page"). Each card is 63 × 88 mm.</p>
					<JobPanel
						job={job}
						disabled={items.length === 0}
						onGenerate={generate}
						onCancel={cancel}
						onRetry={retryFailed}
						onGenerateAnyway={generateAnyway}
					/>
				</div>
			</section>

			<section aria-labelledby="print-preview-heading" className="flex flex-col gap-4">
				<h2 id="print-preview-heading" className="font-heading text-xl font-semibold">
					First page
				</h2>
				<SheetPreview items={paginate(items)[0] ?? []} paper={paper} gapMm={gapMm} cutMarks={cutMarks} />
			</section>
		</div>
	);
}

interface OptionSwitchProps {
	id: string;
	label: string;
	checked: boolean;
	disabled: boolean;
	onChange: (checked: boolean) => void;
	children: ReactNode;
}

function OptionSwitch({ id, label, checked, disabled, onChange, children }: OptionSwitchProps) {
	return (
		<Field orientation="horizontal">
			<Switch id={id} checked={checked} disabled={disabled} onCheckedChange={onChange} />
			<FieldContent>
				<FieldLabel htmlFor={id}>{label}</FieldLabel>
				<FieldDescription>{children}</FieldDescription>
			</FieldContent>
		</Field>
	);
}

interface JobPanelProps {
	job: JobState;
	disabled: boolean;
	onGenerate: () => void;
	onCancel: () => void;
	onRetry: (job: Extract<JobState, { status: 'failed' }>) => void;
	onGenerateAnyway: (job: Extract<JobState, { status: 'failed' }>) => void;
}

function JobPanel({ job, disabled, onGenerate, onCancel, onRetry, onGenerateAnyway }: JobPanelProps) {
	if (job.status === 'preparing' || job.status === 'building') {
		const label =
			job.status === 'building' ? 'Building the PDF' : `Preparing ${job.done} of ${job.total} images`;
		const value = job.status === 'building' ? null : job.total === 0 ? 100 : Math.round((job.done / job.total) * 100);
		return (
			<div className="flex flex-col gap-3">
				<Progress value={value}>
					<ProgressLabel>{label}</ProgressLabel>
					{value !== null && <ProgressValue />}
				</Progress>
				<Button variant="outline" className="self-start" onClick={onCancel}>
					Cancel
				</Button>
			</div>
		);
	}

	if (job.status === 'failed') {
		return (
			<Alert variant="destructive">
				<CircleAlertIcon />
				<AlertTitle>
					{job.failures.length} {job.failures.length === 1 ? 'image' : 'images'} could not be loaded
				</AlertTitle>
				<AlertDescription>
					<ul className="list-disc pl-4">
						{job.failures.map((failure) => (
							<li key={failure.imageKey}>{failure.name}</li>
						))}
					</ul>
					<div className="mt-3 flex flex-wrap gap-2">
						<Button variant="outline" size="sm" onClick={() => onRetry(job)}>
							<RotateCcwIcon data-icon="inline-start" />
							Try again
						</Button>
						<Button variant="outline" size="sm" onClick={() => onGenerateAnyway(job)}>
							Generate with placeholders
						</Button>
					</div>
				</AlertDescription>
			</Alert>
		);
	}

	return (
		<div className="flex flex-col gap-3">
			{job.status === 'error' && (
				<p role="alert" className="text-sm text-destructive">
					The PDF could not be built. Try again, or switch to standard quality.
				</p>
			)}
			{job.status === 'ready' ? (
				<div className="flex flex-wrap gap-2" role="status">
					<span className="sr-only">PDF ready, {job.pages} pages.</span>
					<Button nativeButton={false} render={<a href={job.url} download={job.fileName} />}>
						<DownloadIcon data-icon="inline-start" />
						Download PDF
					</Button>
					<Button variant="outline" nativeButton={false} render={<a href={job.url} target="_blank" rel="noopener" />}>
						<ExternalLinkIcon data-icon="inline-start" />
						Open in new tab
					</Button>
					<Button variant="ghost" onClick={onGenerate}>
						Generate again
					</Button>
				</div>
			) : (
				<Button className="self-start" onClick={onGenerate} disabled={disabled}>
					<PrinterIcon data-icon="inline-start" />
					Generate PDF
				</Button>
			)}
		</div>
	);
}

interface SheetPreviewProps {
	items: PrintItem[];
	paper: PaperSize;
	gapMm: number;
	cutMarks: boolean;
}

// The first page to scale: card slots, thumbnails and cut marks where the PDF puts them.
function SheetPreview({ items, paper, gapMm, cutMarks }: SheetPreviewProps) {
	const layout = getSheetLayout(paper, gapMm);
	const marks = cutMarks ? getCutMarks(layout) : [];
	const { pageWidth: w, pageHeight: h } = layout;

	return (
		<div className="max-w-md rounded-sm bg-white shadow-md ring-1 ring-foreground/10">
			<svg
				viewBox={`0 0 ${w} ${h}`}
				role="img"
				aria-label={`Preview of the first page: ${items.length} ${items.length === 1 ? 'card' : 'cards'}`}
				className="block h-auto w-full"
			>
				{layout.slots.map((slot, index) => {
					const item = items[index];
					const y = h - slot.y - slot.height;
					return item ? (
						<PreviewCard key={index} item={item} x={slot.x} y={y} width={slot.width} height={slot.height} />
					) : (
						<rect key={index} x={slot.x} y={y} width={slot.width} height={slot.height} fill="none" stroke="#ddd" strokeDasharray="4 4" />
					);
				})}
				{marks.map((mark, index) => (
					<line key={index} x1={mark.x1} y1={h - mark.y1} x2={mark.x2} y2={h - mark.y2} stroke="#555" strokeWidth={0.5} />
				))}
			</svg>
		</div>
	);
}

interface PreviewCardProps {
	item: PrintItem;
	x: number;
	y: number;
	width: number;
	height: number;
}

function PreviewCard({ item, ...box }: PreviewCardProps) {
	if (item.source.kind === 'custom') return <CustomPreviewCard item={item} card={item.source.card} {...box} />;
	return <PreviewImage href={item.thumbnailUrl} name={item.name} {...box} />;
}

function CustomPreviewCard({ item, card, ...box }: PreviewCardProps & { card: Extract<PrintItem['source'], { kind: 'custom' }>['card'] }) {
	const image = useCustomCardImage(card);
	return <PreviewImage href={image.status === 'ready' ? image.url : undefined} name={item.name} {...box} />;
}

function PreviewImage({ href, name, ...box }: { href?: string; name: string; x: number; y: number; width: number; height: number }) {
	if (!href) return <rect {...box} fill="#eee" stroke="#ccc" />;
	return (
		<image href={href} {...box} preserveAspectRatio="xMidYMid slice">
			<title>{name}</title>
		</image>
	);
}
