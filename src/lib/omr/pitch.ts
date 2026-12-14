export type Clef = 'treble' | 'bass' | 'alto';
export const CLEFS: Clef[] = ['treble', 'bass', 'alto'];

const LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'] as const;
export type Letter = (typeof LETTERS)[number];

/** Diatonic step number (C0 = 0) of each clef's bottom staff line. */
const BOTTOM_LINE: Record<Clef, number> = {
	treble: 2 + 7 * 4, // E4
	bass: 4 + 7 * 2, // G2
	alto: 3 + 7 * 3 // F3
};

export interface Pitch {
	letter: Letter;
	octave: number;
	/** -1 flat, 0 natural, 1 sharp — from the key signature. */
	alter: -1 | 0 | 1;
}

/**
 * `step` counts half-spaces up from the bottom staff line: 0 = bottom line, 1 = first space,
 * 8 = top line, negative = below the staff. `alter`, from an accidental in the bar, overrides
 * the key signature.
 */
export function pitchAt(clef: Clef, step: number, key = 0, alter?: -1 | 0 | 1): Pitch {
	const n = BOTTOM_LINE[clef] + step;
	const letter = LETTERS[((n % 7) + 7) % 7];
	return { letter, octave: Math.floor(n / 7), alter: alter ?? keyAlter(letter, key) };
}

/** Order in which key signatures add sharps; flats are the reverse. */
const SHARP_ORDER: Letter[] = ['F', 'C', 'G', 'D', 'A', 'E', 'B'];

/** `key` is the key signature: +n sharps or -n flats. */
export function keyAlter(letter: Letter, key: number): -1 | 0 | 1 {
	if (key > 0) return SHARP_ORDER.slice(0, key).includes(letter) ? 1 : 0;
	if (key < 0) return SHARP_ORDER.slice(7 + key).includes(letter) ? -1 : 0;
	return 0;
}

export function formatPitch(p: Pitch, withOctave = false): string {
	return labelFor(p, withOctave ? 'octave' : 'letter');
}

/** Major key for each signature, from 7 flats to 7 sharps. */
export const MAJOR = ['C♭', 'G♭', 'D♭', 'A♭', 'E♭', 'B♭', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F♯', 'C♯'];
/** Relative minor for each signature, from 7 flats to 7 sharps. */
export const MINOR = ['A♭', 'E♭', 'B♭', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F♯', 'C♯', 'G♯', 'D♯', 'A♯'];

/** Letters a key signature changes, in the order they're written. */
export function keyLetters(key: number): Letter[] {
	return key >= 0 ? SHARP_ORDER.slice(0, key) : [...SHARP_ORDER].reverse().slice(0, -key);
}

export const KEYS: { value: number; label: string }[] = [-7, -6, -5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6, 7].map(
	(n) => ({
		value: n,
		label: n === 0 ? 'None · C major' : `${Math.abs(n)}${n > 0 ? '♯' : '♭'} · ${MAJOR[n + 7]} major`
	})
);

const SOLFEGE: Record<Letter, string> = { C: 'Do', D: 'Re', E: 'Mi', F: 'Fa', G: 'Sol', A: 'La', B: 'Ti' };

/** Label text for a note. Solfège is fixed-do (C is always Do). */
export function labelFor(p: Pitch, style: 'letter' | 'octave' | 'solfege'): string {
	const acc = p.alter === 1 ? '♯' : p.alter === -1 ? '♭' : '';
	if (style === 'solfege') return SOLFEGE[p.letter] + acc;
	return p.letter + acc + (style === 'octave' ? p.octave : '');
}

/** One colour per letter, rainbow order C→B, each dark enough for white text. */
export const LETTER_COLOURS: Record<Letter, string> = {
	C: '#d32f2f',
	D: '#e66a00',
	E: '#a67c00',
	F: '#2e7d32',
	G: '#00838f',
	A: '#3949ab',
	B: '#8e24aa'
};
