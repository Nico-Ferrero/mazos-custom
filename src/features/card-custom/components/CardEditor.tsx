import { CircleAlertIcon, ImageIcon, ImageUpIcon, LayersIcon, RotateCcwIcon, Trash2Icon } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type DragEvent, type KeyboardEvent, type PointerEvent } from 'react';
import { scryfallApi, spaceScryfallRequest } from '@/core/api/scryfall.client';
import {
	deleteArtwork,
	getArtwork,
	getDeck,
	refreshCardSnapshots,
	resetDeckCard,
	saveArtwork,
	updateDeckCard,
} from '@/features/decks/deck-repository';
import { getDeckCardKey } from '@/features/decks/deck-images';
import type { ArtCrop, CardStyle, Deck, DeckCard } from '@/features/decks/deck.types';
import { backfillDeckSnapshots, needsSnapshotBackfill } from '@/features/decks/snapshot-backfill';
import { PageTrail } from '@/shared/components/PageTrail';
import { withBase } from '@/shared/lib/paths';
import { cn } from '@/shared/lib/utils';
import { Alert, AlertDescription, AlertTitle } from '@/shared/ui/alert';
import { Button } from '@/shared/ui/button';
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/shared/ui/empty';
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel, FieldLegend, FieldSet } from '@/shared/ui/field';
import { Input } from '@/shared/ui/input';
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from '@/shared/ui/input-group';
import { Skeleton } from '@/shared/ui/skeleton';
import { Slider } from '@/shared/ui/slider';
import { Spinner } from '@/shared/ui/spinner';
import { ToggleGroup, ToggleGroupItem } from '@/shared/ui/toggle-group';
import { prepareArtwork } from '../artwork-file';
import { clampCrop, DEFAULT_CROP, MAX_ZOOM, panCrop } from '../crop-geometry';
import { getBaseImageUrl, readCardEditorParams, validateArtworkFile } from '../customization';
import { getFullArtSupport, getOriginalStyleSupport, resolveCardStyle, type StyleSupport } from '../card-styles';
import type { Box, FrameTemplate } from '../frame-templates';
import { loadFullArtAssets } from '../fullart/fullart-assets';
import { FRAME } from '../fullart/fullart-layout';
import { renderFullArtCard, type FullArtAssets } from '../fullart/render-fullart';
import { loadImage, loadTitleFont, renderCustomCard } from '../render-card';
import { buildTypeLine, MAX_SUBTYPES_LENGTH, normalizeSubtypes, splitTypeLine, TYPE_SEPARATOR, validateSubtypes } from '../type-line';

const SITE_NAME = 'Mazos Custom';
const DECKS_LINK = { label: 'My decks', href: withBase('/decks') };
// Keyboard panning step in card pixels (the card is ~745 px wide); Shift moves 4x.
const KEY_PAN_STEP = 12;
const KEY_ZOOM_STEP = 0.1;

type LoadState =
	| { status: 'loading' }
	| { status: 'not-found'; deck?: Deck }
	| { status: 'error'; deck?: Deck; message: string }
	| { status: 'unsupported'; deck: Deck; card: DeckCard; reason: string }
	| ({ status: 'ready'; deck: Deck; card: DeckCard; cardKey: string } & StyleResources);

// What each style needs to draw the preview; null when the style is not available.
interface StyleResources {
	original: { baseImage: HTMLImageElement; template: FrameTemplate } | null;
	originalSupport: StyleSupport;
	fullArt: FullArtAssets | null;
	fullArtSupport: StyleSupport;
}

const STYLE_LABELS: Record<CardStyle, string> = { original: 'Original', fullart: 'Full art' };

// Completes a deck saved before cards carried their rules text (needed by Full art).
async function withCompleteSnapshot(deck: Deck, signal: AbortSignal): Promise<Deck> {
	if (!deck.cards.some(needsSnapshotBackfill)) return deck;
	try {
		return (
			(await backfillDeckSnapshots(deck, { api: scryfallApi, space: spaceScryfallRequest, signal, save: refreshCardSnapshots })) ??
			deck
		);
	} catch {
		// Offline or rate limited: the card still opens with what it has.
		return deck;
	}
}

interface DraftArt {
	image: ImageBitmap;
	width: number;
	height: number;
	// Set for an artwork already in IndexedDB; a new upload carries its blob until saved.
	artworkId?: string;
	blob?: Blob;
}

function deckHref(deck: Deck) {
	return withBase(`/deck?id=${encodeURIComponent(deck.id)}`);
}

// /card/edit?deck=&card= — replaces a deck card's art, name and subtypes; everything else stays printed.
export function CardEditor() {
	const [state, setState] = useState<LoadState>({ status: 'loading' });
	const [initialArt, setInitialArt] = useState<DraftArt | null>(null);

	useEffect(() => {
		const params = readCardEditorParams(window.location.search);
		if (!params) {
			setState({ status: 'not-found' });
			return;
		}
		const controller = new AbortController();
		(async () => {
			const stored = await getDeck(params.deckId);
			const found = stored?.cards.find((entry) => getDeckCardKey(entry) === params.cardKey);
			if (!stored || !found) return setState({ status: 'not-found', deck: stored });
			document.title = `Customize ${found.card.name} · ${SITE_NAME}`;
			const deck = await withCompleteSnapshot(stored, controller.signal);
			const card = deck.cards.find((entry) => getDeckCardKey(entry) === params.cardKey) ?? found;
			const support = getOriginalStyleSupport(card.card);
			const baseUrl = getBaseImageUrl(card.card);
			const originalSupport: StyleSupport = !support.supported
				? support
				: baseUrl
					? { supported: true }
					: { supported: false, reason: 'This card has no image to customize.' };
			const fullArtSupport = getFullArtSupport(card.card);
			if (!originalSupport.supported && !fullArtSupport.supported) {
				return setState({ status: 'unsupported', deck, card, reason: fullArtSupport.reason });
			}
			try {
				const [baseImage, fullArt, artwork] = await Promise.all([
					support.supported && baseUrl ? loadImage(baseUrl, controller.signal) : null,
					fullArtSupport.supported ? loadFullArtAssets(card.card, { signal: controller.signal }) : null,
					card.custom ? getArtwork(card.custom.artworkId) : undefined,
					loadTitleFont(),
				]);
				if (artwork) {
					const image = await createImageBitmap(artwork.blob);
					setInitialArt({ image, width: artwork.width, height: artwork.height, artworkId: artwork.id });
				}
				setState({
					status: 'ready',
					deck,
					card,
					cardKey: params.cardKey,
					original: baseImage && support.supported ? { baseImage, template: support.template } : null,
					originalSupport,
					fullArt,
					fullArtSupport,
				});
			} catch (error) {
				if (controller.signal.aborted) return;
				setState({ status: 'error', deck, message: error instanceof Error ? error.message : 'Unknown error.' });
			}
		})().catch(() => !controller.signal.aborted && setState({ status: 'error', message: 'This browser could not read its saved decks.' }));
		return () => controller.abort();
	}, []);

	const deck = state.status === 'loading' ? undefined : state.deck;
	const back = deck ? { label: 'Back to deck', href: deckHref(deck) } : DECKS_LINK;
	const trail = (
		<PageTrail
			parent={DECKS_LINK}
			links={deck ? [{ label: deck.name, href: deckHref(deck) }] : []}
			current={state.status === 'loading' ? undefined : 'Customize'}
			back={back}
			className="mb-4"
		/>
	);

	if (state.status === 'loading') {
		return (
			<>
				{trail}
				<div aria-busy="true" className="grid gap-8 md:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
					<p className="sr-only">Loading card</p>
					<Skeleton className="aspect-63/88 w-full rounded-[4.75%/3.5%]" />
					<div className="flex flex-col gap-4">
						<Skeleton className="h-8 w-64" />
						<Skeleton className="h-9 w-full" />
						<Skeleton className="h-32 w-full" />
					</div>
				</div>
			</>
		);
	}

	if (state.status === 'not-found') {
		return (
			<>
				{trail}
				<Empty>
					<EmptyHeader>
						<EmptyMedia variant="icon">
							<LayersIcon />
						</EmptyMedia>
						<EmptyTitle>Card not found</EmptyTitle>
						<EmptyDescription>This card is not in any deck saved in this browser.</EmptyDescription>
					</EmptyHeader>
					<EmptyContent>
						<Button render={<a href={back.href} />} nativeButton={false}>
							{back.label}
						</Button>
					</EmptyContent>
				</Empty>
			</>
		);
	}

	if (state.status === 'error') {
		return (
			<>
				{trail}
				<Alert variant="destructive">
					<CircleAlertIcon />
					<AlertTitle>Could not open the card</AlertTitle>
					<AlertDescription>{state.message}</AlertDescription>
				</Alert>
			</>
		);
	}

	if (state.status === 'unsupported') {
		return (
			<>
				{trail}
				<Empty>
					<EmptyHeader>
						<EmptyMedia variant="icon">
							<CircleAlertIcon />
						</EmptyMedia>
						<EmptyTitle>{state.card.card.name} can't be customized yet</EmptyTitle>
						<EmptyDescription>{state.reason}</EmptyDescription>
					</EmptyHeader>
					<EmptyContent>
						<Button render={<a href={deckHref(state.deck)} />} nativeButton={false}>
							Back to deck
						</Button>
					</EmptyContent>
				</Empty>
			</>
		);
	}

	return (
		<>
			{trail}
			<EditorForm
				deck={state.deck}
				card={state.card}
				cardKey={state.cardKey}
				resources={state}
				initialArt={initialArt}
			/>
		</>
	);
}

interface EditorFormProps {
	deck: Deck;
	card: DeckCard;
	cardKey: string;
	resources: StyleResources;
	initialArt: DraftArt | null;
}

function EditorForm({ deck, card, cardKey, resources, initialArt }: EditorFormProps) {
	const { original, fullArt } = resources;
	const [style, setStyle] = useState<CardStyle>(() => {
		const resolved = resolveCardStyle(card);
		if (resolved === 'original' && original) return 'original';
		return fullArt ? 'fullart' : 'original';
	});
	const originalName = card.card.name;
	const [name, setName] = useState(card.customName ?? originalName);
	const { base: baseType, subtypes: originalSubtypes } = splitTypeLine(card.card.type_line);
	const [subtypes, setSubtypes] = useState(card.customSubtypes ?? originalSubtypes);
	const subtypesError = validateSubtypes(subtypes);
	const subtypesChanged = normalizeSubtypes(subtypes) !== originalSubtypes;
	// Only a valid change is previewed; an invalid one shows the printed type line.
	const previewTypeLine = subtypesChanged && !subtypesError ? buildTypeLine(baseType, subtypes) : undefined;
	const [art, setArt] = useState<DraftArt | null>(initialArt);
	const [crop, setCrop] = useState<ArtCrop>(card.custom?.crop ?? card.cardArtCrop ?? DEFAULT_CROP);
	const [fileError, setFileError] = useState<string | null>(null);
	const [processing, setProcessing] = useState(false);
	const [dragOver, setDragOver] = useState(false);
	const [saving, setSaving] = useState(false);
	const [saveError, setSaveError] = useState<string | null>(null);
	const [warnings, setWarnings] = useState<string[]>([]);
	const canvasRef = useRef<HTMLCanvasElement>(null);
	const fileRef = useRef<HTMLInputElement>(null);
	const artBoxRef = useRef<Box | null>(null);
	// Size of the image under the art box (the upload, or the card's own art in Full art).
	const artSizeRef = useRef<{ width: number; height: number } | null>(null);
	const dragRef = useRef<{ id: number; x: number; y: number } | null>(null);
	const backHref = deckHref(deck);

	// Re-render at most once per frame while typing, dragging or zooming.
	useEffect(() => {
		const frame = requestAnimationFrame(() => {
			const canvas = canvasRef.current;
			if (!canvas) return;
			const trimmed = name.trim();
			const customName = trimmed && trimmed !== originalName ? trimmed : undefined;
			const draftArt = art ? { image: art.image, crop } : undefined;
			let result: { artBox: Box; warnings: string[] };
			if (style === 'fullart' && fullArt) {
				const rendered = renderFullArtCard({
					canvas,
					card: card.card,
					name: customName,
					typeLine: previewTypeLine,
					art: draftArt,
					cardArtCrop: crop,
					assets: fullArt,
				});
				artSizeRef.current = rendered.artSize;
				result = rendered;
			} else if (original) {
				result = renderCustomCard({
					canvas,
					baseImage: original.baseImage,
					template: original.template,
					manaCost: card.card.mana_cost,
					name: customName,
					typeLine: previewTypeLine,
					art: draftArt,
				});
				artSizeRef.current = art;
			} else {
				return;
			}
			artBoxRef.current = result.artBox;
			setWarnings((previous) => (previous.join() === result.warnings.join() ? previous : result.warnings));
		});
		return () => cancelAnimationFrame(frame);
	}, [art, card.card, crop, fullArt, name, original, originalName, previewTypeLine, style]);

	// The art can be moved when there is one under the art box.
	const movable = Boolean(art) || (style === 'fullart' && Boolean(fullArt?.cardArt));

	// Bitmaps hold decoded pixels: free the previous one when the artwork is replaced or removed.
	const artRef = useRef(art);
	const replaceArt = useCallback((next: DraftArt | null) => {
		const previous = artRef.current;
		artRef.current = next;
		setArt(next);
		if (previous && previous !== next) previous.image.close();
	}, []);

	const handleFile = useCallback(async (file: File | undefined) => {
		if (!file) return;
		const error = validateArtworkFile(file);
		setFileError(error);
		if (error) return;
		setProcessing(true);
		try {
			const prepared = await prepareArtwork(file);
			const image = await createImageBitmap(prepared.blob);
			replaceArt({ image, width: prepared.width, height: prepared.height, blob: prepared.blob });
			setCrop(DEFAULT_CROP);
		} catch (cause) {
			setFileError(cause instanceof Error ? cause.message : 'This image could not be read.');
		} finally {
			setProcessing(false);
		}
	}, [replaceArt]);

	const toCanvasPoint = (event: PointerEvent<HTMLCanvasElement>) => {
		const canvas = event.currentTarget;
		const rect = canvas.getBoundingClientRect();
		return {
			x: ((event.clientX - rect.left) * canvas.width) / rect.width,
			y: ((event.clientY - rect.top) * canvas.height) / rect.height,
		};
	};

	const insideArt = (point: { x: number; y: number }) => {
		const box = artBoxRef.current;
		return Boolean(box && point.x >= box.x && point.x <= box.x + box.w && point.y >= box.y && point.y <= box.y + box.h);
	};

	const handlePointerDown = (event: PointerEvent<HTMLCanvasElement>) => {
		if (!movable) return;
		const point = toCanvasPoint(event);
		if (!insideArt(point)) return;
		event.currentTarget.setPointerCapture(event.pointerId);
		dragRef.current = { id: event.pointerId, ...point };
	};

	const handlePointerMove = (event: PointerEvent<HTMLCanvasElement>) => {
		const point = toCanvasPoint(event);
		const drag = dragRef.current;
		event.currentTarget.style.cursor = movable && (drag || insideArt(point)) ? (drag ? 'grabbing' : 'grab') : '';
		const size = artSizeRef.current;
		if (!drag || drag.id !== event.pointerId || !size || !artBoxRef.current) return;
		const delta = { dx: point.x - drag.x, dy: point.y - drag.y };
		dragRef.current = { id: drag.id, ...point };
		const box = artBoxRef.current;
		setCrop((current) => panCrop(current, delta, size, box));
	};

	const endDrag = () => {
		dragRef.current = null;
	};

	const handleKeyDown = (event: KeyboardEvent<HTMLCanvasElement>) => {
		const size = artSizeRef.current;
		if (!movable || !size || !artBoxRef.current) return;
		const step = KEY_PAN_STEP * (event.shiftKey ? 4 : 1);
		const moves: Record<string, { dx: number; dy: number }> = {
			ArrowLeft: { dx: -step, dy: 0 },
			ArrowRight: { dx: step, dy: 0 },
			ArrowUp: { dx: 0, dy: -step },
			ArrowDown: { dx: 0, dy: step },
		};
		const box = artBoxRef.current;
		if (moves[event.key]) {
			setCrop((current) => panCrop(current, moves[event.key], size, box));
		} else if (event.key === '+' || event.key === '=') {
			setCrop((current) => clampCrop({ ...current, zoom: current.zoom + KEY_ZOOM_STEP }));
		} else if (event.key === '-') {
			setCrop((current) => clampCrop({ ...current, zoom: current.zoom - KEY_ZOOM_STEP }));
		} else {
			return;
		}
		event.preventDefault();
	};

	const handleDrop = (event: DragEvent<HTMLDivElement>) => {
		event.preventDefault();
		setDragOver(false);
		void handleFile(event.dataTransfer.files[0]);
	};

	const removeArtwork = () => {
		replaceArt(null);
		setCrop(DEFAULT_CROP);
	};

	const resetToOriginal = () => {
		setStyle(original ? 'original' : 'fullart');
		setName(originalName);
		setSubtypes(originalSubtypes);
		replaceArt(null);
		setCrop(DEFAULT_CROP);
		setFileError(null);
	};

	const save = async () => {
		if (subtypesError) {
			document.getElementById('card-subtypes')?.focus();
			return;
		}
		setSaving(true);
		setSaveError(null);
		let newArtworkId: string | undefined;
		try {
			const trimmed = name.trim();
			const customName = trimmed && trimmed !== originalName ? trimmed : null;
			let artworkId = art?.artworkId;
			if (art && !artworkId && art.blob) {
				newArtworkId = await saveArtwork(art.blob, { width: art.width, height: art.height });
				artworkId = newArtworkId;
			}
			const custom = art && artworkId ? { artworkId, crop: clampCrop(crop) } : null;
			const customSubtypes = subtypesChanged ? normalizeSubtypes(subtypes) : null;
			// Saving in Full art always keeps Full art, even with nothing else changed.
			const savedStyle = style === 'fullart' ? style : null;
			const cardArtCrop =
				style === 'fullart' && !art && (crop.x !== 0 || crop.y !== 0 || crop.zoom !== 1) ? clampCrop(crop) : null;
			const saved =
				customName || custom || customSubtypes !== null || savedStyle || cardArtCrop
					? await updateDeckCard(deck.id, cardKey, { customName, customSubtypes, custom, style: savedStyle, cardArtCrop })
					: await resetDeckCard(deck.id, cardKey);
			if (!saved) throw new Error('The card is no longer in this deck.');
			window.location.assign(backHref);
		} catch (cause) {
			if (newArtworkId) await deleteArtwork(newArtworkId).catch(() => undefined);
			setSaveError(cause instanceof Error ? cause.message : 'The changes could not be saved.');
			setSaving(false);
		}
	};

	const nameChanged = name !== originalName;
	const fullArtStyle = style === 'fullart';
	const canvasSize = fullArtStyle || !original
		? { width: FRAME.width, height: FRAME.height }
		: { width: original.baseImage.naturalWidth, height: original.baseImage.naturalHeight };
	const unavailable = (['original', 'fullart'] as const).flatMap((option) => {
		const support = option === 'original' ? resources.originalSupport : resources.fullArtSupport;
		return support.supported ? [] : [{ option, reason: support.reason }];
	});

	return (
		<article className="flex flex-col gap-6">
			<header className="flex flex-col gap-1">
				<h1 className="text-2xl font-semibold tracking-tight">Customize {originalName}</h1>
				<p className="text-sm text-muted-foreground">
					{fullArtStyle
						? 'Full art redraws the card on a new frame with the art across the whole card. Rules text, mana cost and card type come from the card.'
						: 'Only the art, the name and the subtypes change. Rules text, mana cost, card type and frame stay as printed.'}
				</p>
			</header>
			<div className="grid items-start gap-8 md:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] lg:grid-cols-[minmax(0,26rem)_minmax(0,30rem)]">
				<figure className="flex flex-col gap-2 md:sticky md:top-4">
					<canvas
						ref={canvasRef}
						width={canvasSize.width}
						height={canvasSize.height}
						tabIndex={movable ? 0 : -1}
						role="img"
						aria-label={`Preview of ${name.trim() || originalName} in the ${STYLE_LABELS[style]} style${movable ? '. Use the arrow keys to move the art and + or - to zoom.' : ''}`}
						onPointerDown={handlePointerDown}
						onPointerMove={handlePointerMove}
						onPointerUp={endDrag}
						onPointerCancel={endDrag}
						onKeyDown={handleKeyDown}
						className="aspect-63/88 h-auto w-full touch-none rounded-[4.75%/3.5%] bg-muted outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
					/>
					<figcaption className="text-xs text-muted-foreground">
						{movable ? 'Drag the art to move it, or focus the card and use the arrow keys.' : 'Preview'}
					</figcaption>
					{warnings.length > 0 && (
						<Alert>
							<CircleAlertIcon />
							<AlertDescription>{warnings.join(' ')}</AlertDescription>
						</Alert>
					)}
				</figure>

				<form
					className="flex flex-col gap-6"
					onSubmit={(event) => {
						event.preventDefault();
						void save();
					}}
				>
					<FieldGroup>
						<FieldSet>
							<FieldLegend variant="label" id="card-style-label">
								Style
							</FieldLegend>
							<ToggleGroup
								aria-labelledby="card-style-label"
								aria-describedby={unavailable.length > 0 ? 'card-style-help' : undefined}
								variant="outline"
								spacing={0}
								value={[style]}
								onValueChange={(value: string[]) => {
									const next = value[0];
									if (next === 'original' || next === 'fullart') setStyle(next);
								}}
							>
								<ToggleGroupItem value="original" disabled={!original} className="px-4">
									{STYLE_LABELS.original}
								</ToggleGroupItem>
								<ToggleGroupItem value="fullart" disabled={!fullArt} className="px-4">
									{STYLE_LABELS.fullart}
								</ToggleGroupItem>
							</ToggleGroup>
							{unavailable.length > 0 && (
								<FieldDescription id="card-style-help">
									{unavailable.map(({ option, reason }) => `${STYLE_LABELS[option]} is unavailable: ${reason}`).join(' ')}
								</FieldDescription>
							)}
						</FieldSet>

						<Field>
							<FieldLabel htmlFor="card-name">Card name</FieldLabel>
							<div className="flex gap-2">
								<Input
									id="card-name"
									value={name}
									maxLength={60}
									autoComplete="off"
									onChange={(event) => setName(event.target.value)}
								/>
								<Button type="button" variant="outline" disabled={!nameChanged} onClick={() => setName(originalName)}>
									<RotateCcwIcon data-icon="inline-start" />
									Reset name
								</Button>
							</div>
							<FieldDescription>Long names shrink to fit before the mana cost.</FieldDescription>
						</Field>

						{baseType && (
							<Field data-invalid={subtypesError ? true : undefined}>
								<FieldLabel htmlFor="card-subtypes">Subtypes</FieldLabel>
								<div className="flex gap-2">
									<InputGroup>
										<InputGroupAddon>
											<InputGroupText id="card-base-type">
												{baseType}
												{TYPE_SEPARATOR.trimEnd()}
											</InputGroupText>
										</InputGroupAddon>
										<InputGroupInput
											id="card-subtypes"
											value={subtypes}
											maxLength={MAX_SUBTYPES_LENGTH + 20}
											autoComplete="off"
											placeholder="None"
											aria-invalid={subtypesError ? true : undefined}
											aria-describedby={`card-base-type card-subtypes-help${subtypesError ? ' card-subtypes-error' : ''}`}
											onChange={(event) => setSubtypes(event.target.value)}
										/>
									</InputGroup>
									<Button
										type="button"
										variant="outline"
										disabled={subtypes === originalSubtypes}
										onClick={() => setSubtypes(originalSubtypes)}
									>
										<RotateCcwIcon data-icon="inline-start" />
										Reset subtypes
									</Button>
								</div>
								<FieldDescription id="card-subtypes-help">
									The card type stays the same so it still plays as the original.
								</FieldDescription>
								{subtypesError && <FieldError id="card-subtypes-error">{subtypesError}</FieldError>}
							</Field>
						)}

						<FieldSet>
							<FieldLegend>Artwork</FieldLegend>
							{fullArtStyle && !art && (
								<FieldDescription>
									{fullArt?.cardArt
										? 'Using the card’s own art. Upload an image to replace it.'
										: 'The card’s own art could not be loaded. Upload an image to use as the art.'}
								</FieldDescription>
							)}
							<div
								onDragOver={(event) => {
									event.preventDefault();
									setDragOver(true);
								}}
								onDragLeave={() => setDragOver(false)}
								onDrop={handleDrop}
								data-drag-over={dragOver || undefined}
								className={cn(
									'flex flex-col items-center gap-3 rounded-xl border border-dashed p-6 text-center',
									'data-drag-over:border-primary data-drag-over:bg-muted',
								)}
							>
								<ImageUpIcon className="size-6 text-muted-foreground" aria-hidden="true" />
								<p className="text-sm text-muted-foreground">Drop an image here, up to 15 MB.</p>
								<Button type="button" variant="outline" disabled={processing} onClick={() => fileRef.current?.click()}>
									{processing && <Spinner data-icon="inline-start" />}
									{art ? 'Replace image' : 'Choose image'}
								</Button>
								<input
									ref={fileRef}
									id="artwork-file"
									type="file"
									accept="image/*"
									className="sr-only"
									tabIndex={-1}
									aria-label="Artwork image file"
									onChange={(event) => {
										void handleFile(event.target.files?.[0]);
										event.target.value = '';
									}}
								/>
							</div>
							{fileError && <FieldError>{fileError}</FieldError>}

							<Field>
								<FieldLabel id="zoom-label">Zoom</FieldLabel>
								<Slider
									aria-labelledby="zoom-label"
									min={1}
									max={MAX_ZOOM}
									step={0.01}
									value={[crop.zoom]}
									disabled={!movable}
									onValueChange={(value) => {
										const zoom = Array.isArray(value) ? value[0] : value;
										setCrop((current) => clampCrop({ ...current, zoom }));
									}}
								/>
							</Field>
							<div className="flex flex-wrap gap-2">
								<Button type="button" variant="outline" size="sm" disabled={!movable} onClick={() => setCrop(DEFAULT_CROP)}>
									<RotateCcwIcon data-icon="inline-start" />
									Reset crop
								</Button>
								{fullArtStyle && fullArt?.cardArt ? (
									<Button type="button" variant="outline" size="sm" disabled={!art} onClick={removeArtwork}>
										<ImageIcon data-icon="inline-start" />
										Use card art
									</Button>
								) : (
									<Button type="button" variant="outline" size="sm" disabled={!art} onClick={removeArtwork}>
										<Trash2Icon data-icon="inline-start" />
										Remove artwork
									</Button>
								)}
							</div>
						</FieldSet>
					</FieldGroup>

					{saveError && (
						<Alert variant="destructive">
							<CircleAlertIcon />
							<AlertTitle>Could not save</AlertTitle>
							<AlertDescription>{saveError}</AlertDescription>
						</Alert>
					)}

					<div className="flex flex-wrap items-center gap-2">
						<Button type="submit" disabled={saving || processing}>
							{saving && <Spinner data-icon="inline-start" />}
							Save
						</Button>
						<Button variant="outline" render={<a href={backHref} />} nativeButton={false}>
							Cancel
						</Button>
						<Button type="button" variant="ghost" className="ml-auto" onClick={resetToOriginal}>
							Reset to original
						</Button>
					</div>
				</form>
			</div>
		</article>
	);
}
