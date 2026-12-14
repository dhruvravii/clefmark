import { describe, expect, it } from 'vitest';
import { formatPitch, keyAlter, labelFor, pitchAt } from './pitch.ts';

describe('pitchAt', () => {
	it('names treble clef lines and spaces', () => {
		expect([0, 1, 2, 3, 4, 5, 6, 7, 8].map((s) => formatPitch(pitchAt('treble', s)))).toEqual(
			['E', 'F', 'G', 'A', 'B', 'C', 'D', 'E', 'F']
		);
	});
	it('puts middle C one ledger line below treble and above bass', () => {
		expect(formatPitch(pitchAt('treble', -2), true)).toBe('C4');
		expect(formatPitch(pitchAt('bass', 10), true)).toBe('C4');
		expect(formatPitch(pitchAt('alto', 4), true)).toBe('C4');
	});
	it('names bass clef lines', () => {
		expect([0, 2, 4, 6, 8].map((s) => formatPitch(pitchAt('bass', s)))).toEqual(['G', 'B', 'D', 'F', 'A']);
	});
});

describe('key signatures', () => {
	it('applies sharps and flats in order', () => {
		expect(keyAlter('F', 1)).toBe(1);
		expect(keyAlter('C', 1)).toBe(0);
		expect(keyAlter('B', -1)).toBe(-1);
		expect(keyAlter('E', -2)).toBe(-1);
		expect(keyAlter('A', -2)).toBe(0);
		expect(formatPitch(pitchAt('treble', 1, 2))).toBe('F♯');
	});
	it('labels in solfège', () => {
		expect(labelFor(pitchAt('treble', 4, -1), 'solfege')).toBe('Ti♭');
	});
});
