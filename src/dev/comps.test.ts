// Dev tool: list ink components (staff lines removed) near a point.  IMG=... AT=x,y npm run overlay -- -t comps
import { readFileSync } from 'node:fs';
import { Resvg } from '@resvg/resvg-js';
import { it } from 'vitest';
import { components, removeStaffLines } from '../lib/omr/symbols.ts';
import { binarize, grayFromRGBA } from '../lib/omr/image.ts';
import { findStaves } from '../lib/omr/staves.ts';
it('comps', () => {
	if (!process.env.AT) return;
	const b = readFileSync(process.env.IMG!);
	const [W, H] = [b.readUInt32BE(16), b.readUInt32BE(20)];
	const img = new Resvg(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><image width="${W}" height="${H}" href="data:image/png;base64,${b.toString('base64')}"/></svg>`, { background: 'white' }).render();
	const bin = binarize(grayFromRGBA(img.pixels, W, H));
	const staves = findStaves(bin);
	const clean = removeStaffLines(bin, staves);
	const [x, y] = process.env.AT.split(',').map(Number);
	const d = staves[0].spacing;
	if (process.env.ASCII)
		for (let yy = y - 2.5 * d; yy < y + 2.5 * d; yy += 2) {
			let row = '';
			for (let xx = x - 3 * d; xx < x + 3 * d; xx += 1) row += clean.data[Math.round(yy) * W + Math.round(xx)] ? '#' : bin.data[Math.round(yy) * W + Math.round(xx)] ? '-' : '.';
			console.log(row);
		}
	for (const c of components(clean, bin, x - 3 * d, y - 3 * d, x + 3 * d, y + 3 * d))
		if (c.area > 10) console.log('comp', c.x0, c.y0, 'w', ((c.x1 - c.x0 + 1) / d).toFixed(2), 'h', ((c.y1 - c.y0 + 1) / d).toFixed(2), 'area', c.area);
});
