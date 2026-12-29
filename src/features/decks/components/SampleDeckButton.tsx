import { FlaskConicalIcon } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/shared/ui/button';
import { Spinner } from '@/shared/ui/spinner';
import { createDeck } from '../deck-repository';
import { createSampleDeckInput } from '../fixtures/sample-deck';

interface SampleDeckButtonProps {
	onCreated: () => void;
	variant?: 'default' | 'outline';
}

// Dev-only helper: render it behind `import.meta.env.DEV` so it (and the fixture) never ship.
export function SampleDeckButton({ onCreated, variant = 'outline' }: SampleDeckButtonProps) {
	const [pending, setPending] = useState(false);

	const handleClick = async () => {
		setPending(true);
		try {
			await createDeck(createSampleDeckInput());
			onCreated();
		} finally {
			setPending(false);
		}
	};

	return (
		<Button variant={variant} onClick={handleClick} disabled={pending}>
			{pending ? <Spinner /> : <FlaskConicalIcon />}
			Load sample deck
		</Button>
	);
}
