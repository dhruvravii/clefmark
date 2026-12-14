// Dev tool: run the detector on any image and draw what it found.
//   IMG=path/to/page.png OUT=/tmp/overlay.png npm run overlay
// Green dots = noteheads (with pitch), blue lines = staves found, red line = where notes may start.
import { readFileSync, writeFileSync } from 'node:fs';
import { Resvg } from '@resvg/resvg-js';
import { it } from 'vitest';
import { analyze } from '../lib/omr/analyze.ts';
import { grayFromRGBA } from '../lib/omr/image.ts';
import { formatPitch, pitchAt } from '../lib/omr/pitch.ts';

/** Decodes a PNG/JPEG by having resvg render it inside an SVG. */
function decode(path: string) {
	const bytes = readFileSync(path);
	const mime = bytes[0] === 0x89 ? 'image/png' : 'image/jpeg';
	const { width, height } = sizeOf(bytes);
	const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><image width="${width}" height="${height}" href="data:${mime};base64,${bytes.toString('base64')}"/></svg>`;
	const r = new Resvg(svg, { background: 'white' }).render();
	return { width: r.width, height: r.height, rgba: r.pixels, b64: bytes.toString('base64'), mime };
}

function sizeOf(b: Buffer): { width: number; height: number } {
	if (b[0] === 0x89) return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
	let i = 2;
	while (i < b.length) {
		const marker = b[i + 1];
		const len = b.readUInt16BE(i + 2);
		if (marker >= 0xc0 && marker <= 0xc3) return { height: b.readUInt16BE(i + 5), width: b.readUInt16BE(i + 7) };
		i += 2 + len;
	}
	throw new Error('unknown image size');
}

it('overlay', () => {
	const path = process.env.IMG;
	if (!path) return;
	const img = decode(path);
	const t0 = performance.now();
	const r = analyze(grayFromRGBA(img.rgba, img.width, img.height));
	console.log(`${path}: ${img.width}×${img.height}, ${Math.round(performance.now() - t0)}ms, skew ${r.skewDeg}°, scale ${r.scale}, key ${r.key}`);
	for (const a of r.accidentals) console.log(' acc', a.staff, a.x0, a.y0, a.x1 - a.x0 + 1, a.y1 - a.y0 + 1, a.alter);
	for (const s of r.staves) console.log(' staff', s.clef, 'key', s.key, 'lines', s.lines.map(Math.round).join(','), 'd', s.spacing.toFixed(1), 'x', s.x0, '-', s.x1, 'start', Math.round(s.start));
	const k = 1 / r.scale;
	const marks = [
		...r.staves.flatMap((s) => [
			...s.lines.map((y) => `<line x1="${s.x0 * k}" x2="${s.x1 * k}" y1="${y * k}" y2="${y * k}" stroke="blue" stroke-width="1" opacity="0.5"/>`),
			`<line x1="${s.start * k}" x2="${s.start * k}" y1="${(s.lines[0] - s.spacing) * k}" y2="${(s.lines[4] + s.spacing) * k}" stroke="red" stroke-width="2"/>`,
			`<text x="${s.x0 * k}" y="${(s.lines[0] - s.spacing) * k}" font-size="${s.spacing * k}" fill="blue">${s.clef} ${s.key}</text>`
		]),
		...r.notes.map((n) => {
			const s = r.staves[n.staff];
			const label = formatPitch(pitchAt(s.clef, n.step, r.key, n.alter), true);
			return `<circle cx="${n.x * k}" cy="${n.y * k}" r="${s.spacing * k * 0.3}" fill="lime" opacity="0.8"/><text x="${(n.x + s.spacing * 0.7) * k}" y="${(n.y - s.spacing * 0.4) * k}" font-size="${s.spacing * k * 0.8}" fill="#c00" font-family="sans-serif">${label}</text>`;
		})
	];
	const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${img.width}" height="${img.height}"><image width="${img.width}" height="${img.height}" href="data:${img.mime};base64,${img.b64}"/>${marks.join('')}</svg>`;
	writeFileSync(process.env.OUT ?? '/tmp/overlay.png', new Resvg(svg, { background: 'white', font: { loadSystemFonts: true } }).render().asPng());
});
