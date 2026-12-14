// Symbol-level helpers shared by the header reader and the accidental reader.
import type { Binary } from './image.ts';
import type { StaffLines } from './staves.ts';

export type Alter = -1 | 0 | 1;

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

/**
 * 8-connected ink components of `clean` (staff lines removed) inside a rectangle, left to right.
 * Pieces that the staff-line removal cut apart — joined in `original` only through erased line
 * pixels, like a flat's stem and bowl — are rejoined. Pieces that merely sit close together,
 * like neighbouring sharps, are not.
 */
export function components(
	clean: Binary,
	original: Binary,
	rx0: number,
	ry0: number,
	rx1: number,
	ry1: number
): Comp[] {
	const { width, data } = clean;
	rx0 = Math.max(0, Math.round(rx0));
	ry0 = Math.max(0, Math.round(ry0));
	rx1 = Math.min(width - 1, Math.round(rx1));
	ry1 = Math.min(clean.height - 1, Math.round(ry1));
	const label = new Map<number, number>();
	const comps: Comp[] = [];
	for (let y = ry0; y <= ry1; y++) {
		for (let x = rx0; x <= rx1; x++) {
			const start = y * width + x;
			if (!data[start] || label.has(start)) continue;
			const id = comps.length;
			const c: Comp = { x0: x, x1: x, y0: y, y1: y, area: 0, pixels: [] };
			const stack = [start];
			label.set(start, id);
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
						if (data[q] && !label.has(q)) {
							label.set(q, id);
							stack.push(q);
						}
					}
				}
			}
			comps.push(c);
		}
	}

	// Union pieces joined by a short vertical run of erased ink (a stroke crossing a line)...
	const parent = comps.map((_, i) => i);
	const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
	const erased = (x: number, y: number) => original.data[y * width + x] === 1 && data[y * width + x] === 0;
	for (let x = rx0; x <= rx1; x++) {
		for (let y = ry0 + 1; y < ry1; y++) {
			if (!erased(x, y) || erased(x, y - 1)) continue;
			let end = y;
			while (end + 1 < ry1 && erased(x, end + 1)) end++;
			const above = label.get((y - 1) * width + x);
			const below = label.get((end + 1) * width + x);
			if (end - y < 6 && above !== undefined && below !== undefined) parent[find(above)] = find(below);
			y = end;
		}
	}
	// ...or a flat's bowl meeting its stem on a line: a gap of a pixel or two along an erased
	// line, with one side a lone thin stem. (Two sharps can be just as close, but neither is a
	// bare stem.)
	const isStem = (i: number) => comps[i].x1 - comps[i].x0 <= 3 && comps[i].y1 - comps[i].y0 >= 4 * (comps[i].x1 - comps[i].x0 + 1);
	for (let y = ry0; y <= ry1; y++) {
		for (let x = rx0 + 1; x < rx1; x++) {
			if (!erased(x, y) || erased(x - 1, y)) continue;
			let end = x;
			while (end + 1 < rx1 && erased(end + 1, y)) end++;
			const left = label.get(y * width + x - 1);
			const right = label.get(y * width + end + 1);
			if (end - x < 2 && left !== undefined && right !== undefined && (isStem(left) || isStem(right)))
				parent[find(left)] = find(right);
			x = end;
		}
	}
	const merged = new Map<number, Comp>();
	comps.forEach((c, i) => {
		const root = find(i);
		const m = merged.get(root);
		if (!m) merged.set(root, c);
		else
			merged.set(root, {
				x0: Math.min(m.x0, c.x0),
				x1: Math.max(m.x1, c.x1),
				y0: Math.min(m.y0, c.y0),
				y1: Math.max(m.y1, c.y1),
				area: m.area + c.area,
				pixels: m.pixels.concat(c.pixels)
			});
	});
	return [...merged.values()].sort((a, b) => a.x0 - b.x0);
}

interface Stroke {
	x: number;
	top: number;
	bottom: number;
}

/**
 * Sharp: two long vertical strokes. Natural: two strokes, the left reaching the top and the
 * right reaching the bottom. Flat: one stroke on the left with a bowl at its foot.
 */
export function classifyAccidental(c: Comp, width: number, d: number): Alter | null {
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
