import { classifyAccidental, components } from './symbols.ts';
import type { Binary } from './image.ts';
import type { Notehead } from './notes.ts';
import type { Staff } from './staves.ts';

import type { Alter } from './symbols.ts';

export type { Alter };

export interface Accidental {
	staff: number;
	x0: number;
	x1: number;
	y0: number;
	y1: number;
	alter: Alter;
}


/**
 * Reads accidentals written in the bars and applies them the way a player does: an accidental
 * changes its note and every later note on the same line/space in that staff, until the barline.
 *
 * `clean` has the staff lines removed; `bin` still has them (for finding barlines). Sets `alter`
 * on affected notes and returns the notes with any heads that were really part of an accidental
 * sign dropped.
 */
export function applyAccidentals(
	clean: Binary,
	bin: Binary,
	staves: Staff[],
	notes: Notehead[]
): { notes: Notehead[]; accidentals: Accidental[] } {
	const accidentals: Accidental[] = [];
	const fake = new Set<Notehead>();

	staves.forEach((staff, si) => {
		const d = staff.spacing;
		const top = staff.lines[0];
		const bottom = staff.lines[4];
		const mine = notes.filter((n) => n.staff === si);
		for (const c of components(clean, bin, staff.start, top - 3 * d, staff.x1, bottom + 3 * d)) {
			const kind = classifyAccidental(c, clean.width, d);
			if (kind === null) continue;
			// A sign can't be mistaken for anything with a head on a stem, so heads found inside
			// one were misreads of the sign itself.
			mine.filter((n) => n.x >= c.x0 && n.x <= c.x1 && n.y >= c.y0 && n.y <= c.y1).forEach((n) => fake.add(n));
			accidentals.push({ staff: si, x0: c.x0, x1: c.x1, y0: c.y0, y1: c.y1, alter: kind });
		}
	});

	const kept = notes.filter((n) => !fake.has(n));

	staves.forEach((staff, si) => {
		const d = staff.spacing;
		const mine = kept.filter((n) => n.staff === si).sort((a, b) => a.x - b.x);
		const bars = findBarlines(bin, staff, mine);

		// Each sign belongs to the head just to its right on the same line/space.
		const own = new Map<Notehead, Alter>();
		for (const acc of accidentals.filter((a) => a.staff === si)) {
			// Sharps and naturals are centred on their note; a flat's bowl sits on it, below the stem.
			const y = acc.alter === -1 ? acc.y1 - 0.5 * d : (acc.y0 + acc.y1) / 2;
			const step = (staff.lines[4] - y) / (d / 2);
			let best: Notehead | null = null;
			let bestCost = Infinity;
			for (const n of mine) {
				const dx = n.x - acc.x1;
				const ds = Math.abs(n.step - step);
				// Chords stack their signs in columns, so allow more room for an exact match.
				if (dx <= 0 || dx > (ds < 0.6 ? 4 : 2) * d || ds > 1.2) continue;
				const cost = ds * 3 + dx / d;
				if (cost < bestCost) [best, bestCost] = [n, cost];
			}
			if (best && !own.has(best)) own.set(best, acc.alter);
		}

		// Walk the staff left to right, carrying accidentals until each barline.
		let bar = 0;
		let carried = new Map<number, Alter>();
		for (const n of mine) {
			while (bar < bars.length && bars[bar] < n.x) {
				bar++;
				carried = new Map();
			}
			const a = own.get(n);
			if (a !== undefined) carried.set(n.step, a);
			const alter = carried.get(n.step);
			if (alter !== undefined) n.alter = alter;
		}
	});

	return { notes: kept, accidentals };
}

/**
 * x of each barline: a thin vertical stroke running exactly from the top staff line to the
 * bottom one, with no notehead beside it (that would make it a stem).
 */
export function findBarlines(bin: Binary, staff: Staff, notes: Notehead[]): number[] {
	const d = staff.spacing;
	const { width, data } = bin;
	const y0 = Math.round(staff.lines[0]);
	const y1 = Math.round(staff.lines[4]);
	const spans = (x: number) => {
		for (let y = y0; y <= y1; y++) if (!data[y * width + x]) return false;
		return true;
	};
	const bars: number[] = [];
	for (let x = Math.round(staff.start); x <= staff.x1; ) {
		if (!spans(x)) {
			x++;
			continue;
		}
		let end = x;
		while (end + 1 <= staff.x1 && spans(end + 1)) end++;
		const mid = (x + end) / 2;
		const thin = end - x + 1 <= 0.8 * d;
		const stem = notes.some((n) => Math.abs(n.x - mid) < 1.2 * d);
		if (thin && !stem) bars.push(mid);
		x = end + 1;
	}
	return bars;
}
