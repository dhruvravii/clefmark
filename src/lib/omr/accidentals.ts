import { components, type Comp } from './header.ts';
import type { Binary } from './image.ts';
import type { Notehead } from './notes.ts';
import type { Staff } from './staves.ts';

export type Alter = -1 | 0 | 1;

export interface Accidental {
	staff: number;
	x0: number;
	x1: number;
	y0: number;
	y1: number;
	alter: Alter;
}

interface Stroke {
	x: number;
	top: number;
	bottom: number;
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
		for (const c of components(clean, staff.start, top - 3 * d, staff.x1, bottom + 3 * d)) {
			const kind = classify(c, clean.width, d);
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
 * Sharp: two long vertical strokes. Natural: two strokes, the left reaching the top and the
 * right reaching the bottom. Flat: one stroke on the left with a bowl at its foot.
 */
function classify(c: Comp, width: number, d: number): Alter | null {
	const w = c.x1 - c.x0 + 1;
	const h = c.y1 - c.y0 + 1;
	if (h < 1.5 * d || h > 3.6 * d || w < 0.35 * d || w > 1.5 * d) return null;

	// Pixel mask of the component in its bounding box.
	const mask = new Uint8Array(w * h);
	for (const p of c.pixels) {
		const x = p % width;
		const y = (p - x) / width;
		mask[(y - c.y0) * w + (x - c.x0)] = 1;
	}

	// Longest vertical run per column, grouped into thin strokes.
	const runs: { top: number; bottom: number }[] = [];
	for (let x = 0; x < w; x++) {
		let best = { top: 0, bottom: -1 };
		let start = -1;
		for (let y = 0; y <= h; y++) {
			if (y < h && mask[y * w + x]) {
				if (start < 0) start = y;
			} else if (start >= 0) {
				if (y - 1 - start > best.bottom - best.top) best = { top: start, bottom: y - 1 };
				start = -1;
			}
		}
		runs.push(best);
	}
	const strokes: Stroke[] = [];
	for (let x = 0; x < w; ) {
		if (runs[x].bottom - runs[x].top + 1 < 0.55 * h) {
			x++;
			continue;
		}
		let end = x;
		while (end + 1 < w && runs[end + 1].bottom - runs[end + 1].top + 1 >= 0.55 * h) end++;
		if (end - x + 1 <= Math.max(2, 0.3 * d)) {
			const longest = runs.slice(x, end + 1).reduce((a, b) => (b.bottom - b.top > a.bottom - a.top ? b : a));
			strokes.push({ x: (x + end) / 2, ...longest });
		}
		x = end + 1;
	}

	if (strokes.length === 2) {
		const [l, r] = strokes;
		if (r.x - l.x < 0.25 * d) return null;
		const leftHigh = l.top < 0.15 * h && l.bottom < h - 0.15 * h;
		const rightLow = r.bottom > h - 1 - 0.15 * h && r.top > 0.15 * h;
		return leftHigh && rightLow ? 0 : 1;
	}

	if (strokes.length === 1) {
		const s = strokes[0];
		if (s.x > 0.35 * w || s.bottom - s.top + 1 < 0.8 * h) return null;
		// Ink to the right of the stem: a bowl in the lower part, nothing much in the upper part.
		const fill = (y0: number, y1: number) => {
			let ink = 0;
			let all = 0;
			for (let y = Math.floor(y0); y < y1; y++) {
				for (let x = Math.ceil(s.x + 0.15 * d); x < w; x++) {
					ink += mask[y * w + x];
					all++;
				}
			}
			return all ? ink / all : 0;
		};
		const upper = fill(0, h * 0.45);
		const lower = fill(h * 0.6, h);
		return lower > 0.25 && upper < 0.1 && w >= 0.55 * d ? -1 : null;
	}
	return null;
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
