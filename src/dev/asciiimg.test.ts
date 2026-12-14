// Dev tool: ASCII view of any image region as analysed ('#' ink, '+' filled hole).
//   IMG=... UP=2 AT=x,y,r npm run overlay -- -t asciiimg   (x,y in analysed = upscaled coords)
import { readFileSync } from 'node:fs';
import { Resvg } from '@resvg/resvg-js';
import { it } from 'vitest';
import { binarize, fillSmallHoles, grayFromRGBA, upscale } from '../lib/omr/image.ts';
it('asciiimg', () => {
	if (!process.env.AT) return;
	const b = readFileSync(process.env.IMG!);
	const png = b[0] === 0x89;
	let W = 0, H = 0;
	if (png) [W, H] = [b.readUInt32BE(16), b.readUInt32BE(20)];
	else for (let i = 2; i < b.length; ) { const m = b[i + 1]; const len = b.readUInt16BE(i + 2); if (m >= 0xc0 && m <= 0xc3) { H = b.readUInt16BE(i + 5); W = b.readUInt16BE(i + 7); break; } i += 2 + len; }
	const img = new Resvg(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><image width="${W}" height="${H}" href="data:${png ? 'image/png' : 'image/jpeg'};base64,${b.toString('base64')}"/></svg>`, { background: 'white' }).render();
	let g = grayFromRGBA(img.pixels, W, H);
	if (process.env.UP) g = upscale(g, Number(process.env.UP));
	const bin = binarize(g);
	const solid = fillSmallHoles(bin, Number(process.env.D ?? 19.4));
	const [x, y, r = 30] = process.env.AT.split(',').map(Number);
	for (let yy = y - r; yy <= y + r; yy += 1) {
		let row = '';
		for (let xx = x - r; xx <= x + r; xx += 1) {
			const i = yy * g.width + xx;
			row += bin.data[i] ? '#' : solid.data[i] ? '+' : '.';
		}
		console.log(String(yy).padStart(4), row);
	}
});
