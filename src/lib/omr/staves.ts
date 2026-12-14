import type { Binary } from './image.ts';
import type { Clef } from './pitch.ts';

export interface Staff {
	/** Centre y of the five lines, top to bottom. */
	lines: number[];
	/** Distance between adjacent lines. */
	spacing: number;
	/** Typical line thickness in px. */
	thickness: number;
	x0: number;
	x1: number;
	clef: Clef;
	/** Where notes may begin, after the clef, key and time signatures. */
	start: number;
	/** Key signature read from the staff: +n sharps, -n flats. */
	key: number;
}

export type StaffLines = Omit<Staff, 'clef' | 'start' | 'key'>;

interface LineRun {
	y0: number;
	y1: number;
	x0: number;
	x1: number;
}

/** Most common vertical ink run length up to `max` px: on a music page, the staff line thickness. */
function typicalThickness(bin: Binary, max = 12): number {
	const { width, height, data } = bin;
	const counts = new Array(max + 1).fill(0);
	for (let x = 0; x < width; x += 3) {
		let run = 0;
		for (let y = 0; y <= height; y++) {
			if (y < height && data[y * width + x]) run++;
			else if (run) {
				if (run <= max) counts[run]++;
				run = 0;
			}
		}
	}
	return Math.max(1, counts.indexOf(Math.max(...counts)));
}

/**
 * Marks ink that is part of a thin horizontal stroke: pixels whose vertical run is no thicker
 * than a staff line. A beam lying along a staff line is excluded, so the line stays thin.
 */
function thinMask(bin: Binary, maxRun: number): Uint8Array {
	const { width, height, data } = bin;
	const out = new Uint8Array(width * height);
	for (let x = 0; x < width; x++) {
		let start = -1;
		for (let y = 0; y <= height; y++) {
			const ink = y < height && data[y * width + x];
			if (ink && start < 0) start = y;
			else if (!ink && start >= 0) {
				if (y - start <= maxRun) for (let k = start; k < y; k++) out[k * width + x] = 1;
				start = -1;
			}
		}
	}
	return out;
}

/**
 * Horizontal coverage of a row: thin-stroke segments at least `minSeg` long (bridging 2px
 * gaps), chained while gaps between them stay under `maxGap` (notes and beams interrupt lines).
 */
function rowCoverage(thin: Uint8Array, width: number, y: number, minSeg: number, maxGap: number) {
	const row = y * width;
	let best = { len: 0, x0: 0, x1: 0 };
	let cur = { len: 0, x0: -1, x1: -1 };
	let segStart = -1;
	let last = -1;
	const endSegment = () => {
		if (segStart < 0) return;
		const len = last - segStart + 1;
		if (len >= minSeg) {
			if (cur.x1 >= 0 && segStart - cur.x1 <= maxGap) cur = { len: cur.len + len, x0: cur.x0, x1: last };
			else cur = { len, x0: segStart, x1: last };
			if (cur.len > best.len) best = { ...cur };
		}
	};
	for (let x = 0; x < width; x++) {
		if (!thin[row + x]) continue;
		if (segStart < 0 || x - last > 3) {
			endSegment();
			segStart = x;
		}
		last = x;
	}
	endSegment();
	return best;
}

/** Finds 5-line staves: groups of long horizontal lines at equal spacing. */
export function findStaves(bin: Binary): StaffLines[] {
	const { width, height } = bin;
	const minLen = Math.max(60, width * 0.08);
	const thin = thinMask(bin, typicalThickness(bin) + 2);
	const minSeg = Math.max(8, Math.round(width / 150));

	// 1. Rows covered by long thin horizontal strokes, merged into line segments.
	const runs: LineRun[] = [];
	for (let y = 0; y < height; y++) {
		const r = rowCoverage(thin, width, y, minSeg, width * 0.25);
		// Long enough end to end, and mostly made of line (clefs and notes interrupt it).
		if (r.x1 - r.x0 + 1 < minLen || r.len < 0.4 * (r.x1 - r.x0 + 1)) continue;
		const prev = runs.at(-1);
		if (prev && prev.y1 === y - 1) {
			prev.y1 = y;
			prev.x0 = Math.min(prev.x0, r.x0);
			prev.x1 = Math.max(prev.x1, r.x1);
		} else runs.push({ y0: y, y1: y, x0: r.x0, x1: r.x1 });
	}
	const mid = (r: LineRun) => (r.y0 + r.y1) / 2;
	const thickness = (r: LineRun) => r.y1 - r.y0 + 1;
	const length = (r: LineRun) => r.x1 - r.x0 + 1;

	// Most long runs are staff lines, so their typical thickness tells beams (much thicker) apart.
	const typical = [...runs.map(thickness)].sort((a, b) => a - b)[Math.floor(runs.length / 2)] ?? 1;
	const lines = runs.filter((r) => thickness(r) <= Math.max(3, 2.5 * typical));

	// 2. Greedily take five lines with consistent spacing and similar extents, and no other
	// line in between (which would mean we've skipped across staves).
	const staves: StaffLines[] = [];
	for (let i = 0; i < lines.length; i++) {
		let found: number[] | null = null;
		for (let j = i + 1; j < lines.length && !found; j++) {
			const d = mid(lines[j]) - mid(lines[i]);
			if (d < 4) continue;
			if (d > height / 8) break;
			const tol = Math.max(1.5, d * 0.15);
			const group = [i, j];
			for (let k = 2; k < 5; k++) {
				const want = mid(lines[i]) + d * k;
				let match = -1;
				for (let m = group.at(-1)! + 1; m < lines.length && mid(lines[m]) <= want + tol; m++) {
					if (Math.abs(mid(lines[m]) - want) <= tol && overlaps(lines[m], lines[i])) match = m;
				}
				if (match < 0) break;
				group.push(match);
			}
			if (group.length < 5 || !overlaps(lines[j], lines[i])) continue;
			const longest = Math.max(...group.map((g) => length(lines[g])));
			if (group.some((g) => length(lines[g]) < 0.6 * longest)) continue;
			const intruder = lines.some(
				(r, m) =>
					!group.includes(m) &&
					mid(r) > mid(lines[i]) &&
					mid(r) < mid(lines[group[4]]) &&
					length(r) >= 0.6 * longest &&
					group.every((g) => Math.abs(mid(r) - mid(lines[g])) > tol)
			);
			if (!intruder) found = group;
		}
		if (!found) continue;
		const ys = found.map((g) => mid(lines[g]));
		const xs0 = found.map((g) => lines[g].x0).sort((a, b) => a - b);
		const xs1 = found.map((g) => lines[g].x1).sort((a, b) => a - b);
		const thick = found.map((g) => thickness(lines[g])).sort((a, b) => a - b);
		const spacing = (ys[4] - ys[0]) / 4;
		// Thick "lines" are beams or solid bars, not staff lines.
		if (thick[2] > spacing * 0.4) continue;
		staves.push({ lines: ys, spacing, thickness: thick[2], x0: xs0[2], x1: xs1[2] });
		i = found[4];
	}
	return staves;
}

function overlaps(a: LineRun, b: LineRun): boolean {
	const shared = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
	return shared > 0.5 * Math.min(a.x1 - a.x0, b.x1 - b.x0);
}

/**
 * Treble clefs reach well above and below the staff; bass clefs sit inside it. Looks at ink just
 * after the staff's start (skipping the system barline that joins a grand staff).
 */
export function guessClef(bin: Binary, staff: StaffLines): Clef {
	const { spacing: d, lines } = staff;
	const xa = Math.round(staff.x0 + 0.6 * d);
	const xb = Math.round(staff.x0 + 3.2 * d);
	const reach = (from: number, to: number) => {
		const dir = Math.sign(to - from);
		let far = 0;
		for (let y = Math.round(from); dir * (to - y) >= 0; y += dir) {
			if (y < 0 || y >= bin.height) break;
			let ink = 0;
			for (let x = xa; x < xb; x++) ink += bin.data[y * bin.width + x];
			if (ink >= 2) far = Math.abs(y - from);
			else if (Math.abs(y - from) > far + 0.3 * d) break;
		}
		return far / d;
	};
	const above = reach(lines[0] - staff.thickness, lines[0] - 2.5 * d);
	const below = reach(lines[4] + staff.thickness, lines[4] + 2.5 * d);
	return above > 0.7 && below > 0.5 ? 'treble' : 'bass';
}
