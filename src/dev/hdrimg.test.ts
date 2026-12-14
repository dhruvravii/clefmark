// Dev tool: show header symbols of staff N of an image, as the analyser sees them.
//   IMG=... STAFF=0 npm run overlay -- -t hdrimg
import { readFileSync } from 'node:fs';
import { Resvg } from '@resvg/resvg-js';
import { it } from 'vitest';
import { binarize, grayFromRGBA, upscale } from '../lib/omr/image.ts';
import { findStaves } from '../lib/omr/staves.ts';
import { classifyAccidental, components, removeStaffLines } from '../lib/omr/symbols.ts';
it('hdrimg', () => {
	if (!process.env.STAFF) return;
	const b = readFileSync(process.env.IMG!);
	const png = b[0] === 0x89;
	let W = 0, H = 0;
	if (png) [W, H] = [b.readUInt32BE(16), b.readUInt32BE(20)];
	else for (let i = 2; i < b.length; ) { const m = b[i + 1]; const len = b.readUInt16BE(i + 2); if (m >= 0xc0 && m <= 0xc3) { H = b.readUInt16BE(i + 5); W = b.readUInt16BE(i + 7); break; } i += 2 + len; }
	const img = new Resvg(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><image width="${W}" height="${H}" href="data:${png ? 'image/png' : 'image/jpeg'};base64,${b.toString('base64')}"/></svg>`, { background: 'white' }).render();
	let g = grayFromRGBA(img.pixels, W, H);
	if (process.env.UP) g = upscale(g, Number(process.env.UP));
	const bin = binarize(g);
	const staves = findStaves(bin);
	const clean = removeStaffLines(bin, staves);
	const s = staves[Number(process.env.STAFF)];
	const d = s.spacing;
	for (const c of components(clean, bin, s.x0, s.lines[0] - 3 * d, s.x0 + 10 * d, s.lines[4] + 3 * d)) {
		if (c.area < 0.1 * d * d) continue;
		console.log('comp x', c.x0, '-', c.x1, 'y', c.y0, '-', c.y1, 'w', ((c.x1 - c.x0 + 1) / d).toFixed(2), 'h', ((c.y1 - c.y0 + 1) / d).toFixed(2), '=>', classifyAccidental(c, clean.width, d));
		if (process.env.SHOW && c.x0 > s.x0 + 2.5 * d) {
			const set = new Set(c.pixels);
			for (let y = c.y0; y <= c.y1; y++) {
				let row = '';
				for (let x = c.x0; x <= c.x1; x++) row += set.has(y * clean.width + x) ? '#' : '.';
				console.log('   ', row);
			}
		}
	}
});
