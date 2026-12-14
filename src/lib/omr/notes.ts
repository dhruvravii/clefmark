import { Integral, type Binary } from './image.ts';
import type { Staff } from './staves.ts';

export interface Notehead {
	x: number;
	y: number;
	staff: number;
	/** Half-spaces above the staff's bottom line (see `pitchAt`). */
	step: number;
	score: number;
	/** Set when an accidental in the bar (on this note or earlier on its line/space) applies. */
	alter?: -1 | 0 | 1;
}

/** How far outside the staff to look, in half-spaces (9 = four ledger lines and a bit). */
const LEDGER_STEPS = 9;

/**
 * Pixel offsets of a notehead-shaped template: a tilted oval that should be ink, and a ring
 * around it that should be paper. Ring pixels on rows where a staff or ledger line may run are
 * dropped — `onLine` says whether the head is centred on a line or in a space. `sides` is the
 * left/right part of the ring: chord neighbours only touch its top and bottom, while beams and
 * flags spill out sideways.
 */
function headTemplate(d: number, thickness: number, onLine: boolean, wide = false) {
	// Whole notes are wider and barely tilted.
	const a = (wide ? 0.8 : 0.56) * d;
	const b = (wide ? 0.48 : 0.42) * d;
	const tilt = ((wide ? -5 : -20) * Math.PI) / 180;
	const [cos, sin] = [Math.cos(tilt), Math.sin(tilt)];
	const lineRows = onLine ? [0, -d, d] : [-0.5 * d, 0.5 * d];
	const inside: number[][] = [];
	const ring: number[][] = [];
	const sides: number[][] = [];
	const r = Math.ceil(1.4 * d);
	for (let dy = -r; dy <= r; dy++) {
		for (let dx = -r; dx <= r; dx++) {
			const u = (dx * cos + dy * sin) / a;
			const v = (-dx * sin + dy * cos) / b;
			const e = u * u + v * v;
			if (e <= 0.8) inside.push([dx, dy]);
			else if (e >= 1.6 && e <= 2.6 && lineRows.every((ly) => Math.abs(dy - ly) > thickness / 2 + 1)) {
				ring.push([dx, dy]);
				if (Math.abs(dx) > 1.2 * Math.abs(dy)) sides.push([dx, dy]);
			}
		}
	}
	return { inside, ring, sides };
}

/**
 * Finds noteheads. Heads always sit centred on a line or space, so for each staff we slide a
 * small box along every line/space position to find solidly inked spots, then keep those that
 * match a notehead's shape: a solid oval with paper around most of it (stems, beams and
 * neighbouring chord notes only touch part of the ring).
 * `solid` should have hollow heads already filled (see `fillSmallHoles`).
 */
export function findNoteheads(solid: Binary, staves: Staff[]): Notehead[] {
	const integral = new Integral(solid.width, solid.height, solid.data);
	const { width, height, data } = solid;
	const found: Notehead[] = [];

	staves.forEach((staff, si) => {
		const d = staff.spacing;
		const bottom = staff.lines[4];
		const templates = [false, true].map((onLine) => [
			headTemplate(d, staff.thickness, onLine),
			headTemplate(d, staff.thickness, onLine, true)
		]);

		const shapeScore = (x: number, y: number, onLine: boolean) => {
			const frac = (pts: number[][]) => {
				let ink = 0;
				for (const [dx, dy] of pts) {
					const px = Math.round(x + dx);
					const py = Math.round(y + dy);
					if (px >= 0 && py >= 0 && px < width && py < height) ink += data[py * width + px];
				}
				return ink / pts.length;
			};
			return Math.max(
				...templates[onLine ? 1 : 0].map((t) => frac(t.inside) - 0.4 * frac(t.ring) - 0.6 * frac(t.sides))
			);
		};

		const hasLedgers = (x: number, s: number) => {
			// Every ledger line from the staff out to the head must be there. Ledger lines stick
			// out either side of the head, so look for those stubs.
			const th = Math.max(1, staff.thickness);
			for (let l = s < 0 ? -2 : 10; s < 0 ? l >= s : l <= s; l += s < 0 ? -2 : 2) {
				const ly = bottom - (l * d) / 2;
				const stub = (xa: number, xb: number) => integral.mean(xa, ly - th, xb, ly + th);
				if (stub(x - 0.95 * d, x - 0.7 * d) < 0.25 && stub(x + 0.7 * d, x + 0.95 * d) < 0.25) return false;
			}
			return true;
		};

		// Heads are about 1.2 spaces wide even a quarter-space above or below centre (clear of any
		// staff line through them); the blob of a rest is about half that.
		const wideEnough = (x: number, y: number) => {
			const run = (yy: number) => {
				const row = Math.round(yy) * width;
				let a = Math.round(x);
				let b = a;
				if (!data[row + a]) return 0;
				while (a > 0 && data[row + a - 1]) a--;
				while (b < width - 1 && data[row + b + 1]) b++;
				return b - a + 1;
			};
			return Math.max(run(y - 0.25 * d), run(y + 0.25 * d)) >= 0.8 * d;
		};

		for (let step = -LEDGER_STEPS; step <= 8 + LEDGER_STEPS; step++) {
			const y = bottom - (step * d) / 2;
			const onLine = step % 2 === 0;
			const core = (x: number) => integral.mean(x - 0.35 * d, y - 0.25 * d, x + 0.35 * d, y + 0.25 * d);

			let best = { x: -1, score: -Infinity };
			const flush = () => {
				if (best.x >= 0 && best.score >= MIN_SHAPE && wideEnough(best.x, y) && (step >= -1 && step <= 9 ? true : hasLedgers(best.x, step))) {
					found.push({ x: best.x, y, staff: si, step, score: best.score });
				}
				best = { x: -1, score: -Infinity };
			};
			for (let x = Math.round(staff.start); x < staff.x1; x++) {
				if (core(x) < 0.85) {
					flush();
					continue;
				}
				const score = shapeScore(x, y, onLine);
				if (score > best.score) best = { x, score };
			}
			flush();
		}
	});

	return dropFlags(dedupe(found, staves), solid, staves);
}

/** The thin vertical ink run (a stem) beside a head, on one side; null if there isn't one. */
function stemBeside(solid: Binary, h: Notehead, d: number, side: -1 | 1) {
	const { width, height, data } = solid;
	const ink = (x: number, y: number) => y >= 0 && y < height && data[y * width + x] === 1;
	let best: { x: number; top: number; bottom: number } | null = null;
	for (let off = 0.25 * d; off <= 0.95 * d; off++) {
		const x = Math.round(h.x + side * off);
		if (x < 0 || x >= width) continue;
		for (let y0 = Math.round(h.y - 0.3 * d); y0 <= h.y + 0.3 * d; y0++) {
			if (!ink(x, y0)) continue;
			let top = y0;
			let bottom = y0;
			while (ink(x, top - 1) || ink(x, top - 2)) top -= ink(x, top - 1) ? 1 : 2;
			while (ink(x, bottom + 1) || ink(x, bottom + 2)) bottom += ink(x, bottom + 1) ? 1 : 2;
			if (!best || bottom - top > best.bottom - best.top) best = { x, top, bottom };
			break;
		}
	}
	if (!best || best.bottom - best.top < 2 * d) return null;
	// A stem is thin along most of its length; a stack of chord heads is not.
	const widths: number[] = [];
	for (let i = 1; i < 8; i++) {
		const y = Math.round(best.top + ((best.bottom - best.top) * i) / 8);
		let a = best.x;
		let b = best.x;
		while (a > 0 && ink(a - 1, y)) a--;
		while (b < width - 1 && ink(b + 1, y)) b++;
		widths.push(b - a + 1);
	}
	widths.sort((p, q) => p - q);
	return widths[3] <= 0.35 * d ? best : null;
}

/**
 * Counts separate thin vertical strokes at least ~2 spaces long crossing the head's row nearby.
 * A head has at most one (its stem); sharps and naturals have two. Columns through a stack of
 * chord heads are long too, but they form a wide group, not a thin stroke.
 */
function strokesThrough(solid: Binary, h: Notehead, d: number): number {
	const { width, height, data } = solid;
	const ink = (x: number, y: number) => y >= 0 && y < height && data[y * width + x] === 1;
	const long: boolean[] = [];
	const x0 = Math.round(h.x - 0.8 * d);
	for (let x = x0; x <= h.x + 0.8 * d; x++) {
		let y = Math.round(h.y);
		while (!ink(x, y) && y < h.y + 0.3 * d) y++;
		if (!ink(x, y)) {
			long.push(false);
			continue;
		}
		let top = y;
		let bottom = y;
		while (ink(x, top - 1)) top--;
		while (ink(x, bottom + 1)) bottom++;
		long.push(bottom - top >= 1.8 * d);
	}
	let strokes = 0;
	for (let i = 0; i < long.length; ) {
		if (!long[i]) {
			i++;
			continue;
		}
		let j = i;
		while (j < long.length && long[j]) j++;
		if (j - i <= 0.35 * d) strokes++;
		i = j;
	}
	return strokes;
}

/**
 * Flags sit at the far end of a stem and can look like heads. Heads hang off the left of a stem
 * going down, or the right of a stem going up; flags are always right of the stem, at its end.
 */
function dropFlags(heads: Notehead[], solid: Binary, staves: Staff[]): Notehead[] {
	return heads.filter((h) => {
		const d = staves[h.staff].spacing;
		if (strokesThrough(solid, h, d) >= 2) return false;
		const stem = stemBeside(solid, h, d, -1);
		if (!stem) return true;
		// Stem on the left rising from this blob: the flag of a down-stem note (or a flat sign).
		if (stem.top < h.y - 2 * d && stem.bottom < h.y + 1.5 * d) return false;
		// Stem on the left falling from it: a down-stem head — unless an up-stem head sits at the
		// stem's foot, in which case this is that note's flag.
		if (stem.bottom > h.y + 2 * d && stem.top > h.y - 0.6 * d) {
			const foot = heads.some(
				(o) => o !== h && o.x < stem.x && stem.x - o.x < 1.3 * d && Math.abs(o.y - stem.bottom) < 0.9 * d
			);
			return !foot;
		}
		// Stem on the right falling from it: heads with a stem on the right point it up, so this is
		// the end of a beam.
		const right = stemBeside(solid, h, d, 1);
		if (right && right.bottom > h.y + 2 * d && right.top > h.y - 0.6 * d) return false;
		return true;
	});
}

/** Minimum (oval ink − ring ink) for a notehead. */
const MIN_SHAPE = 0.6;

/**
 * One head can light up neighbouring steps, and heads between the staves of a grand staff are
 * seen by both. Keep the strongest hit within a staff, then the nearer staff across staves.
 */
function dedupe(heads: Notehead[], staves: Staff[]): Notehead[] {
	const clash = (a: Notehead, b: Notehead) => {
		const d = staves[a.staff].spacing;
		return Math.abs(a.x - b.x) < 0.7 * d && Math.abs(a.y - b.y) < 0.75 * d;
	};
	const perStaff: Notehead[] = [];
	for (const h of [...heads].sort((a, b) => b.score - a.score)) {
		if (!perStaff.some((k) => k.staff === h.staff && clash(k, h))) perStaff.push(h);
	}
	const distToStaff = (h: Notehead) => {
		const s = staves[h.staff];
		return Math.max(0, s.lines[0] - h.y, h.y - s.lines[4]);
	};
	const kept: Notehead[] = [];
	for (const h of perStaff.sort((a, b) => distToStaff(a) - distToStaff(b))) {
		if (!kept.some((k) => k.staff !== h.staff && clash(k, h))) kept.push(h);
	}
	return kept.sort((a, b) => a.staff - b.staff || a.x - b.x || b.y - a.y);
}
