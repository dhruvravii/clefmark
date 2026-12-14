import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { analyze, type Analysis } from './analyze.ts';
import { grayFromRGBA, rotate, type Gray } from './image.ts';
import { formatPitch, pitchAt } from './pitch.ts';

interface Truth {
	width: number;
	height: number;
	notes: { x: number; y: number; pitch: string }[];
}

const FIXTURES = new URL('../../../test-fixtures/', import.meta.url);

function load(name: string): { gray: Gray; truth: Truth } {
	const truth: Truth = JSON.parse(readFileSync(new URL(`${name}.json`, FIXTURES), 'utf8'));
	const rgba = gunzipSync(readFileSync(new URL(`${name}.rgba.gz`, FIXTURES)));
	return { gray: grayFromRGBA(rgba, truth.width, truth.height), truth };
}

/** Matches detections to the true notes by position, then compares pitches. */
export function score(result: Analysis, truth: Truth) {
	const d = (result.staves[0]?.spacing ?? 10) / result.scale;
	const found = result.notes.map((n) => {
		const [x, y] = [n.x / result.scale, n.y / result.scale];
		const p = pitchAt(result.staves[n.staff].clef, n.step, result.key, n.alter);
		return { x, y, pitch: formatPitch(p, true) };
	});
	const unmatched = new Set(found.keys());
	const missed: Truth['notes'] = [];
	const wrong: string[] = [];
	for (const t of truth.notes) {
		let best = -1;
		let bestDist = Infinity;
		for (const i of unmatched) {
			const f = found[i];
			const dist = Math.hypot(f.x - t.x, f.y - t.y);
			if (Math.abs(f.x - t.x) < 0.8 * d && Math.abs(f.y - t.y) < 0.4 * d && dist < bestDist) {
				best = i;
				bestDist = dist;
			}
		}
		if (best < 0) missed.push(t);
		else {
			unmatched.delete(best);
			if (found[best].pitch !== t.pitch) wrong.push(`${t.pitch}≠${found[best].pitch}@${t.x},${t.y}`);
		}
	}
	const extra = [...unmatched].map((i) => found[i]);
	return {
		recall: 1 - missed.length / truth.notes.length,
		precision: found.length ? 1 - extra.length / found.length : 0,
		missed,
		extra,
		wrong
	};
}

const CASES: { name: string; clefs: string[]; key: number }[] = [
	{ name: 'treble-scale', clefs: ['treble', 'treble'], key: 0 },
	{ name: 'bass-melody', clefs: ['bass', 'bass'], key: -1 },
	{ name: 'grand-staff', clefs: ['treble', 'bass', 'treble', 'bass'], key: 3 },
	{ name: 'accidentals', clefs: ['treble', 'bass'], key: -1 },
	{ name: 'hollow-chords', clefs: ['treble', 'bass'], key: 2 },
	{ name: 'dense-eighths', clefs: ['treble'], key: -2 }
];

describe('reading engraved pages', () => {
	for (const c of CASES) {
		it(c.name, () => {
			const { gray, truth } = load(c.name);
			const result = analyze(gray);
			expect(result.staves.map((s) => s.clef)).toEqual(c.clefs);
			expect(result.staves.map((s) => s.key)).toEqual(c.clefs.map(() => c.key));
			const s = score(result, truth);
			expect({ missed: s.missed, extra: s.extra, wrong: s.wrong }).toEqual({ missed: [], extra: [], wrong: [] });
		});
	}
});

describe('reading a skewed photo', () => {
	it('straightens a page rotated by 2°', () => {
		const { gray, truth } = load('grand-staff');
		// rotate(img, -2) turns the page 2° clockwise, which reads as +2° of skew.
		const result = analyze(rotate(gray, -2));
		expect(result.skewDeg).toBeCloseTo(2, 0);
		expect(result.staves).toHaveLength(4);
		// The analysis rotated the page back, so its coordinates are close to the original's.
		const s = score(result, truth);
		expect(s.recall).toBeGreaterThan(0.95);
		expect(s.precision).toBeGreaterThan(0.95);
		expect(s.wrong).toEqual([]);
	});
});

describe('reading a real engraved score (LilyPond)', () => {
	/** Decodes a PNG via resvg, which can render an SVG that embeds it. */
	async function loadPng(path: URL): Promise<Gray> {
		const { Resvg } = await import('@resvg/resvg-js');
		const bytes = readFileSync(path);
		const [w, h] = [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
		const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><image width="${w}" height="${h}" href="data:image/png;base64,${bytes.toString('base64')}"/></svg>`;
		const img = new Resvg(svg, { background: 'white' }).render();
		return grayFromRGBA(img.pixels, w, h);
	}

	it('finds every staff, clef and key on both pages of Bach Invention 1', async () => {
		const p1 = analyze(await loadPng(new URL('real/bach-invention-1-p1.png', FIXTURES)));
		const p2 = analyze(await loadPng(new URL('real/bach-invention-1-p2.png', FIXTURES)));
		// Page 1's last system has two treble staves.
		expect(p1.staves.map((s) => s.clef)).toEqual([...Array(5).fill(['treble', 'bass']).flat(), 'treble', 'treble']);
		expect(p2.staves.map((s) => s.clef)).toEqual(Array(4).fill(['treble', 'bass']).flat());
		expect([p1.key, p2.key]).toEqual([0, 0]);
		// Notes may only start after each staff's clef.
		for (const r of [p1, p2]) for (const n of r.notes) expect(n.x).toBeGreaterThan(r.staves[n.staff].start);
	});

	it('reads the opening of measure 3 correctly', async () => {
		const p1 = analyze(await loadPng(new URL('real/bach-invention-1-p1.png', FIXTURES)));
		// Third staff = treble of system 2, which opens with E5 A5 G5 F5 E5 G5 F5 A5.
		const first8 = p1.notes
			.filter((n) => n.staff === 2)
			.slice(0, 8)
			.map((n) => formatPitch(pitchAt('treble', n.step), true));
		expect(first8).toEqual(['E5', 'A5', 'G5', 'F5', 'E5', 'G5', 'F5', 'A5']);
	});
});

describe('accidentals in a real score', () => {
	it('applies a sharp to its note and carries it to the end of the bar', async () => {
		const { Resvg } = await import('@resvg/resvg-js');
		const bytes = readFileSync(new URL('real/bach-invention-1-p1.png', FIXTURES));
		const [w, h] = [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
		const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><image width="${w}" height="${h}" href="data:image/png;base64,${bytes.toString('base64')}"/></svg>`;
		const p1 = analyze(grayFromRGBA(new Resvg(svg, { background: 'white' }).render().pixels, w, h));
		// Bar 5, bass: C4 D3 E3 ♯F3 G3 E3 F3 D3 — the second F has no sign but is still F♯.
		const bar5 = p1.notes
			.filter((n) => n.staff === 5)
			.slice(0, 8)
			.map((n) => formatPitch(pitchAt('bass', n.step, 0, n.alter), true));
		expect(bar5).toEqual(['C4', 'D3', 'E3', 'F♯3', 'G3', 'E3', 'F♯3', 'D3']);
	});
});
