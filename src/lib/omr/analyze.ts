import { applyAccidentals, type Accidental } from './accidentals.ts';
import { readHeader } from './header.ts';
import { removeStaffLines } from './symbols.ts';
import { binarize, estimateSkew, fillSmallHoles, rotate, upscale, type Gray } from './image.ts';
import { findNoteheads, type Notehead } from './notes.ts';
import { findStaves, guessClef, type Staff } from './staves.ts';

export interface Analysis {
	/** The page as analysed (straightened, maybe enlarged); overlay coordinates refer to it. */
	image: Gray;
	/** How much `image` was enlarged relative to the input. */
	scale: number;
	skewDeg: number;
	staves: Staff[];
	notes: Notehead[];
	/** Sharps, flats and naturals written in the bars (already applied to `notes`). */
	accidentals: Accidental[];
	/** Most common key signature across the staves. */
	key: number;
}

/** Below this staff spacing (px) thin lines blur together, so the page is enlarged first. */
const MIN_SPACING = 12;

export function analyze(input: Gray): Analysis {
	let image = input;
	let scale = 1;
	let bin = binarize(image);
	const skewDeg = estimateSkew(bin);
	if (Math.abs(skewDeg) > 0.05) {
		image = rotate(image, skewDeg);
		bin = binarize(image);
	}

	let found = findStaves(bin);
	if (found.length && median(found.map((s) => s.spacing)) < MIN_SPACING) {
		scale = Math.ceil(MIN_SPACING / median(found.map((s) => s.spacing)));
		image = upscale(image, scale);
		bin = binarize(image);
		found = findStaves(bin);
	} else if (!found.length && image.width < 1600) {
		// Lines may be too faint to find at all at this size.
		scale = 2;
		image = upscale(image, scale);
		bin = binarize(image);
		found = findStaves(bin);
	}
	if (!found.length) return { image, scale, skewDeg, staves: [], notes: [], accidentals: [], key: 0 };

	const clean = removeStaffLines(bin, found);
	const staves: Staff[] = found.map((s) => {
		const header = readHeader(clean, bin, s);
		return { ...s, clef: guessClef(bin, s), start: header.end, key: header.key };
	});

	const d = median(staves.map((s) => s.spacing));
	const solid = fillSmallHoles(bin, d);
	const { notes, accidentals } = applyAccidentals(clean, bin, staves, findNoteheads(solid, staves));
	return { image, scale, skewDeg, staves, notes, accidentals, key: mode(staves.map((s) => s.key)) };
}

function median(xs: number[]): number {
	const s = [...xs].sort((a, b) => a - b);
	return s[Math.floor(s.length / 2)];
}

function mode(xs: number[]): number {
	const counts = new Map<number, number>();
	for (const x of xs) counts.set(x, (counts.get(x) ?? 0) + 1);
	return [...counts.entries()].sort((a, b) => b[1] - a[1] || Math.abs(a[0]) - Math.abs(b[0]))[0]?.[0] ?? 0;
}
