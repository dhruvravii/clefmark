import type { Binary } from './image.ts';
import type { StaffLines } from './staves.ts';
import { classifyAccidental, components, type Comp } from './symbols.ts';

export interface Header {
	/** x where notes may start: after clef, key signature and time signature. */
	end: number;
	/** Key signature: +n sharps, -n flats. */
	key: number;
}

/**
 * Reads the start of a staff: clef, then any sharps/flats (the key signature), then a time
 * signature. Works on symbol sizes, so it needs `clean` to have the staff lines removed.
 */
export function readHeader(clean: Binary, bin: Binary, staff: StaffLines): Header {
	const d = staff.spacing;
	const top = staff.lines[0];
	const bottom = staff.lines[4];
	const fallback = { end: staff.x0 + 2.5 * d, key: 0 };
	const comps = components(clean, bin, staff.x0, top - 3 * d, staff.x0 + 16 * d, bottom + 3 * d).filter(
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

	let sharps = 0;
	let flats = 0;
	// Key signature: a run of sharps or flats, recognised by shape (a time signature digit can be
	// the same size).
	while (rest.length) {
		const c = rest[0];
		const kind = classifyAccidental(c, clean.width, d);
		if ((kind !== 1 && kind !== -1) || c.x0 - end > 1.5 * d) break;
		if (kind === -1) flats++;
		else sharps++;
		end = c.x1;
		rest = rest.slice(1);
	}

	// Time signature: two stacked digits (which may touch via the middle line), or one symbol
	// (common/cut time) across the middle. Only symbols on the staff count: text such as
	// "With pedal" can sit right above it.
	rest = rest.filter((c) => c.y1 >= top && c.y0 <= bottom);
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
