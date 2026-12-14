/** 8-bit grayscale image, row-major. 0 = black, 255 = white. */
export interface Gray {
	width: number;
	height: number;
	data: Uint8ClampedArray;
}

/** 1 = ink, 0 = paper. */
export interface Binary {
	width: number;
	height: number;
	data: Uint8Array;
}

export function grayFromRGBA(rgba: Uint8ClampedArray | Uint8Array, width: number, height: number): Gray {
	const data = new Uint8ClampedArray(width * height);
	for (let i = 0, j = 0; i < data.length; i++, j += 4) {
		// Transparent pixels (e.g. PNG screenshots) count as paper.
		const a = rgba[j + 3] / 255;
		const lum = 0.299 * rgba[j] + 0.587 * rgba[j + 1] + 0.114 * rgba[j + 2];
		data[i] = lum * a + 255 * (1 - a);
	}
	return { width, height, data };
}

/** Sum table with a one-pixel zero border: sum of rect [x0,x1)×[y0,y1) in O(1). */
export class Integral {
	readonly stride: number;
	readonly sums: Float64Array;
	constructor(
		readonly width: number,
		readonly height: number,
		values: ArrayLike<number>
	) {
		this.stride = width + 1;
		this.sums = new Float64Array((width + 1) * (height + 1));
		for (let y = 0; y < height; y++) {
			let row = 0;
			for (let x = 0; x < width; x++) {
				row += values[y * width + x];
				this.sums[(y + 1) * this.stride + x + 1] = this.sums[y * this.stride + x + 1] + row;
			}
		}
	}

	/** Sum over the rect, clipped to the image. */
	sum(x0: number, y0: number, x1: number, y1: number): number {
		x0 = Math.max(0, Math.min(this.width, Math.round(x0)));
		x1 = Math.max(0, Math.min(this.width, Math.round(x1)));
		y0 = Math.max(0, Math.min(this.height, Math.round(y0)));
		y1 = Math.max(0, Math.min(this.height, Math.round(y1)));
		if (x1 <= x0 || y1 <= y0) return 0;
		const s = this.stride;
		return this.sums[y1 * s + x1] - this.sums[y0 * s + x1] - this.sums[y1 * s + x0] + this.sums[y0 * s + x0];
	}

	/** Mean over the rect (0 when empty). */
	mean(x0: number, y0: number, x1: number, y1: number): number {
		const w = Math.min(this.width, Math.round(x1)) - Math.max(0, Math.round(x0));
		const h = Math.min(this.height, Math.round(y1)) - Math.max(0, Math.round(y0));
		return w > 0 && h > 0 ? this.sum(x0, y0, x1, y1) / (w * h) : 0;
	}
}

/**
 * Adaptive (Bradley) threshold: a pixel is ink when it is clearly darker than its neighbourhood.
 * Copes with uneven lighting in phone photos, unlike a single global threshold.
 */
export function binarize(img: Gray): Binary {
	const { width, height, data } = img;
	const integral = new Integral(width, height, data);
	const r = Math.max(8, Math.round(width / 64));
	const out = new Uint8Array(width * height);
	for (let y = 0; y < height; y++) {
		for (let x = 0; x < width; x++) {
			const v = data[y * width + x];
			if (v > 215) continue;
			const mean = integral.mean(x - r, y - r, x + r + 1, y + r + 1);
			if (v < 110 || v < mean * 0.85) out[y * width + x] = 1;
		}
	}
	return { width, height, data: out };
}

/**
 * Estimates page rotation (degrees, clockwise-positive) by finding the shear that makes the
 * horizontal ink projection sharpest — staff lines dominate it on any music page.
 */
export function estimateSkew(bin: Binary, maxDeg = 5): number {
	const { width, height, data } = bin;
	const xs: number[] = [];
	const ys: number[] = [];
	for (let y = 0; y < height; y += 2) {
		for (let x = 0; x < width; x += 2) {
			if (data[y * width + x]) {
				xs.push(x);
				ys.push(y);
			}
		}
	}
	if (xs.length < 100) return 0;
	const pad = Math.ceil(width * Math.tan((maxDeg * Math.PI) / 180)) + 1;
	const hist = new Float64Array(height + 2 * pad);
	const score = (deg: number) => {
		hist.fill(0);
		const t = Math.tan((deg * Math.PI) / 180);
		for (let i = 0; i < xs.length; i++) hist[Math.round(ys[i] - xs[i] * t) + pad]++;
		let s = 0;
		for (const h of hist) s += h * h;
		return s;
	};
	let best = 0;
	let bestScore = score(0);
	for (const [step, span] of [
		[0.25, maxDeg],
		[0.025, 0.25]
	]) {
		const center = best;
		for (let a = center - span; a <= center + span + 1e-9; a += step) {
			const s = score(a);
			if (s > bestScore) [best, bestScore] = [a, s];
		}
	}
	return best;
}

/**
 * Enlarges by an integer factor, copying pixels (no smoothing), so faint thin lines stay exactly
 * as dark as they were.
 */
export function upscale(img: Gray, factor: number): Gray {
	const width = img.width * factor;
	const height = img.height * factor;
	const out = new Uint8ClampedArray(width * height);
	for (let y = 0; y < height; y++) {
		const row = Math.floor(y / factor) * img.width;
		for (let x = 0; x < width; x++) out[y * width + x] = img.data[row + Math.floor(x / factor)];
	}
	return { width, height, data: out };
}

/** Rotates by -deg about the centre (undoing a measured skew), filling with white. */
export function rotate(img: Gray, deg: number): Gray {
	const { width, height, data } = img;
	const out = new Uint8ClampedArray(width * height).fill(255);
	const a = (deg * Math.PI) / 180;
	const [cos, sin] = [Math.cos(a), Math.sin(a)];
	const [cx, cy] = [width / 2, height / 2];
	for (let y = 0; y < height; y++) {
		for (let x = 0; x < width; x++) {
			// Source pixel for output (x, y): rotate forward by +deg.
			const dx = x - cx;
			const dy = y - cy;
			const sx = cx + dx * cos - dy * sin;
			const sy = cy + dx * sin + dy * cos;
			const x0 = Math.floor(sx);
			const y0 = Math.floor(sy);
			if (x0 < 0 || y0 < 0 || x0 >= width - 1 || y0 >= height - 1) continue;
			const fx = sx - x0;
			const fy = sy - y0;
			const i = y0 * width + x0;
			out[y * width + x] =
				data[i] * (1 - fx) * (1 - fy) +
				data[i + 1] * fx * (1 - fy) +
				data[i + width] * (1 - fx) * fy +
				data[i + width + 1] * fx * fy;
		}
	}
	return { width, height, data: out };
}

/**
 * Fills small enclosed paper regions (the inside of half/whole noteheads) so hollow heads look
 * like filled ones. Other small pockets — between a flag and its stem, inside a sharp, between
 * double barlines — run flat along a vertical stroke that continues well past them, so they're
 * left alone. `d` is the staff spacing.
 */
export function fillSmallHoles(bin: Binary, d: number): Binary {
	const { width, height } = bin;
	const maxArea = 0.6 * d * d;
	const maxSide = 1.2 * d;
	const data = bin.data.slice();
	const seen = new Uint8Array(width * height);
	const queue = new Int32Array(width * height);
	for (let start = 0; start < data.length; start++) {
		if (data[start] || seen[start]) continue;
		let head = 0;
		let tail = 0;
		queue[tail++] = start;
		seen[start] = 1;
		let minX = width;
		let maxX = 0;
		let minY = height;
		let maxY = 0;
		let touchesEdge = false;
		while (head < tail) {
			const p = queue[head++];
			const x = p % width;
			const y = (p - x) / width;
			if (x < minX) minX = x;
			if (x > maxX) maxX = x;
			if (y < minY) minY = y;
			if (y > maxY) maxY = y;
			if (x === 0 || y === 0 || x === width - 1 || y === height - 1) touchesEdge = true;
			for (const q of [p - 1, p + 1, p - width, p + width]) {
				if (q < 0 || q >= data.length || data[q] || seen[q]) continue;
				if ((q === p - 1 && x === 0) || (q === p + 1 && x === width - 1)) continue;
				seen[q] = 1;
				queue[tail++] = q;
			}
		}
		const w = maxX - minX + 1;
		const h = maxY - minY + 1;
		if (touchesEdge || tail > maxArea || w > maxSide || h > maxSide || h < 2) continue;
		// Pixels in the outermost two columns: an oval tapers there, a pocket beside a stem doesn't.
		let left = 0;
		let right = 0;
		for (let i = 0; i < tail; i++) {
			const x = queue[i] % width;
			if (x <= minX + 1) left++;
			if (x >= maxX - 1) right++;
		}
		const pocket = (count: number, x: number) => count > 0.9 * h && strokeBeside(bin, x, minY, maxY) > 0.6 * d;
		if (pocket(left, minX - 1) || pocket(right, maxX + 1)) continue;
		for (let i = 0; i < tail; i++) data[queue[i]] = 1;
	}
	return { width, height, data };
}

/** How far the ink in column `x` runs past the rows [y0, y1], measured from their middle. */
function strokeBeside(bin: Binary, x: number, y0: number, y1: number): number {
	const { width, height, data } = bin;
	if (x < 0 || x >= width) return 0;
	const mid = Math.round((y0 + y1) / 2);
	let start = mid;
	while (start > y0 && !data[start * width + x]) start--;
	if (!data[start * width + x]) return 0;
	let top = start;
	let bottom = start;
	while (top > 0 && data[(top - 1) * width + x]) top--;
	while (bottom < height - 1 && data[(bottom + 1) * width + x]) bottom++;
	return Math.max(y0 - top, bottom - y1);
}
