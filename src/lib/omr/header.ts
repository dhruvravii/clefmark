import type { Binary } from './image.ts';
import type { StaffLines } from './staves.ts';

export interface Header {
	/** x where notes may start: after clef, key signature and time signature. */
	end: number;
	/** Key signature: +n sharps, -n flats. */
	key: number;
}

export interface Comp {
	x0: number;
	x1: number;
	y0: number;
	y1: number;
	area: number;
	pixels: number[];
}

/** Copy of `bin` with the staff lines erased wherever nothing crosses them. */
export function removeStaffLines(bin: Binary, staves: StaffLines[]): Binary {
	const { width, height } = bin;
	const data = bin.data.slice();
	for (const s of staves) {
		for (const ly of s.lines) {
			const ya = Math.max(0, Math.round(ly - s.thickness / 2 - 1));
			const yb = Math.min(height - 1, Math.round(ly + s.thickness / 2 + 1));
			for (let x = Math.max(0, Math.floor(s.x0) - 2); x <= Math.min(width - 1, s.x1 + 2); x++) {
				const above = ya > 0 && bin.data[(ya - 1) * width + x];
				const below = yb < height - 1 && bin.data[(yb + 1) * width + x];
				if (above || below) continue;
				for (let y = ya; y <= yb; y++) data[y * width + x] = 0;
			}
		}
	}
	return { width, height, data };
}

/** 8-connected ink components inside a rectangle, left to right. */
export function components(bin: Binary, rx0: number, ry0: number, rx1: number, ry1: number): Comp[] {
	const { width, data } = bin;
	rx0 = Math.max(0, Math.round(rx0));
	ry0 = Math.max(0, Math.round(ry0));
	rx1 = Math.min(width - 1, Math.round(rx1));
	ry1 = Math.min(bin.height - 1, Math.round(ry1));
	const seen = new Set<number>();
	const comps: Comp[] = [];
	for (let y = ry0; y <= ry1; y++) {
		for (let x = rx0; x <= rx1; x++) {
			const start = y * width + x;
			if (!data[start] || seen.has(start)) continue;
			const c: Comp = { x0: x, x1: x, y0: y, y1: y, area: 0, pixels: [] };
			const stack = [start];
			seen.add(start);
			while (stack.length) {
				const p = stack.pop()!;
				const px = p % width;
				const py = (p - px) / width;
				c.area++;
				c.pixels.push(p);
				c.x0 = Math.min(c.x0, px);
				c.x1 = Math.max(c.x1, px);
				c.y0 = Math.min(c.y0, py);
				c.y1 = Math.max(c.y1, py);
				for (let dy = -1; dy <= 1; dy++) {
					for (let dx = -1; dx <= 1; dx++) {
						const qx = px + dx;
						const qy = py + dy;
						if (qx < rx0 || qx > rx1 || qy < ry0 || qy > ry1) continue;
						const q = qy * width + qx;
						if (data[q] && !seen.has(q)) {
							seen.add(q);
							stack.push(q);
						}
					}
				}
			}
			comps.push(c);
		}
	}
	return mergeTouching(comps, width).sort((a, b) => a.x0 - b.x0);
}

/**
 * Rejoins symbols that removing a staff line cut in two (e.g. a flat's stem and bowl): pieces
 * whose pixels come within 4px (the height of an erased line) of each other. Overlapping bounding boxes alone aren't enough — a
 * sharp often sits inside the box of the beamed group next to it.
 */
function mergeTouching(comps: Comp[], width: number): Comp[] {
	const R = 4;
	const near = (a: Comp, b: Comp) => {
		if (a.x0 > b.x1 + R || b.x0 > a.x1 + R || a.y0 > b.y1 + R || b.y0 > a.y1 + R) return false;
		const [small, big] = a.pixels.length < b.pixels.length ? [a, b] : [b, a];
		const set = new Set(big.pixels);
		for (const p of small.pixels) {
			for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) if (set.has(p + dy * width + dx)) return true;
		}
		return false;
	};
	const out: Comp[] = [];
	for (const c of comps) {
		let merged = c;
		for (let i = out.length - 1; i >= 0; i--) {
			if (!near(out[i], merged)) continue;
			const o = out.splice(i, 1)[0];
			merged = {
				x0: Math.min(o.x0, merged.x0),
				x1: Math.max(o.x1, merged.x1),
				y0: Math.min(o.y0, merged.y0),
				y1: Math.max(o.y1, merged.y1),
				area: o.area + merged.area,
				pixels: o.pixels.concat(merged.pixels)
			};
		}
		out.push(merged);
	}
	return out;
}

/**
 * Reads the start of a staff: clef, then any sharps/flats (the key signature), then a time
 * signature. Works on symbol sizes, so it needs `clean` to have the staff lines removed.
 */
export function readHeader(clean: Binary, staff: StaffLines): Header {
	const d = staff.spacing;
	const top = staff.lines[0];
	const bottom = staff.lines[4];
	const fallback = { end: staff.x0 + 2.5 * d, key: 0 };
	const comps = components(clean, staff.x0, top - 3 * d, staff.x0 + 16 * d, bottom + 3 * d).filter(
		// Drop specks, and the system barline / brace at the very start of the staff.
		(c) => c.area > 0.03 * d * d && !(c.x0 <= staff.x0 + 0.3 * d && c.x1 - c.x0 < 0.4 * d)
	);
	const w = (c: Comp) => c.x1 - c.x0 + 1;
	const h = (c: Comp) => c.y1 - c.y0 + 1;

	const clef = comps.find((c) => h(c) >= 2.5 * d && c.x0 < staff.x0 + 2 * d);
	if (!clef) return fallback;
	// Bass clef dots (small bits right beside it) belong to it.
	const dot = (c: Comp) => w(c) < 0.6 * d && h(c) < 0.8 * d;
	let end = Math.max(
		clef.x1,
		...comps.filter((c) => dot(c) && c.x0 <= clef.x1 + 0.3 * d && c.x0 >= clef.x0).map((c) => c.x1)
	);
	let rest = comps.filter((c) => c.x0 > end);

	// Key signature: a run of accidental-sized symbols.
	let sharps = 0;
	let flats = 0;
	while (rest.length) {
		const c = rest[0];
		const isAccidental = h(c) >= 1.6 * d && h(c) <= 3.4 * d && w(c) >= 0.4 * d && w(c) <= 1.4 * d;
		if (!isAccidental || c.x0 - end > 1.5 * d) break;
		if (isFlat(c, clean.width, d)) flats++;
		else sharps++;
		end = c.x1;
		rest = rest.slice(1);
	}

	// Time signature: two stacked digits (which may touch via the middle line), or one symbol
	// (common/cut time) across the middle.
	const first = rest[0];
	const middle = (top + bottom) / 2;
	if (first && first.x0 - end < 2 * d && w(first) >= 0.8 * d && w(first) <= 2.6 * d) {
		const stack = rest.filter((c) => c.x0 < first.x1 && c.x1 > first.x0);
		// Time signatures sit inside the staff: digits fill the top and bottom halves exactly.
		const inside = (c: Comp) => c.y0 >= top - 0.4 * d && c.y1 <= bottom + 0.4 * d;
		const digit = (c: Comp) => inside(c) && h(c) >= 1.4 * d && h(c) <= 2.5 * d;
		const centred = Math.abs((first.y0 + first.y1) / 2 - middle) < 0.5 * d;
		const isCommon = centred && inside(first) && h(first) >= 1.2 * d && h(first) <= 2.6 * d;
		const isStacked =
			stack.some((c) => digit(c) && Math.abs(c.y0 - top) < 0.4 * d) &&
			stack.some((c) => digit(c) && Math.abs(c.y1 - bottom) < 0.4 * d);
		const isJoined = centred && inside(first) && h(first) >= 3.2 * d && h(first) <= 4.6 * d && isBlocky(first, clean.width, d, middle);
		if (isStacked || isCommon || isJoined) end = Math.max(...stack.map((c) => c.x1));
	}

	return { end: end + 0.3 * d, key: flats > sharps ? -flats : sharps };
}

/** Horizontal ink extent of each row of a component. */
function rowSpans(c: Comp, width: number): Map<number, [number, number]> {
	const rows = new Map<number, [number, number]>();
	for (const p of c.pixels) {
		const x = p % width;
		const y = (p - x) / width;
		const r = rows.get(y);
		rows.set(y, r ? [Math.min(r[0], x), Math.max(r[1], x)] : [x, x]);
	}
	return rows;
}

const meanSpread = (spans: [number, [number, number]][]) =>
	spans.reduce((s, [, [a, b]]) => s + (b - a + 1), 0) / Math.max(1, spans.length);

/**
 * Two digits touching through the middle line are wide around the middle and at one end at
 * least. A note whose stem happens to be centred is thin in the middle.
 */
function isBlocky(c: Comp, width: number, d: number, middle: number): boolean {
	const spans = [...rowSpans(c, width).entries()];
	const span = c.y1 - c.y0;
	const at = (from: number, to: number) => meanSpread(spans.filter(([y]) => y >= from && y <= to));
	const ends = Math.max(at(c.y0, c.y0 + span * 0.2), at(c.y1 - span * 0.2, c.y1));
	return at(middle - 0.6 * d, middle + 0.6 * d) >= 0.6 * d && ends >= 0.6 * d;
}

/** A flat is a single thin stem in its upper part; a sharp has two strokes there. */
function isFlat(c: Comp, width: number, d: number): boolean {
	const upper = [...rowSpans(c, width).entries()].filter(([y]) => y < c.y0 + (c.y1 - c.y0) * 0.3);
	return meanSpread(upper) < 0.3 * d;
}
