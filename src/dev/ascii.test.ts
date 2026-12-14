// Dev tool: ASCII view of a fixture region: '#' ink, '+' filled hole, '.' paper.
//   FIX=name AT=x,y[,r] npm run overlay -- -t ascii
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { it } from 'vitest';
import { binarize, fillSmallHoles, grayFromRGBA } from '../lib/omr/image.ts';
it('ascii', () => {
	if (!process.env.AT) return;
	const t = JSON.parse(readFileSync(`test-fixtures/${process.env.FIX}.json`, 'utf8'));
	const bin = binarize(grayFromRGBA(gunzipSync(readFileSync(`test-fixtures/${process.env.FIX}.rgba.gz`)), t.width, t.height));
	const solid = fillSmallHoles(bin, Number(process.env.D ?? 20.6));
	const [x, y, r = 40] = process.env.AT.split(',').map(Number);
	for (let yy = y - r; yy <= y + r; yy++) {
		let row = '';
		for (let xx = x - r; xx <= x + r; xx++) {
			const i = yy * t.width + xx;
			row += bin.data[i] ? '#' : solid.data[i] ? '+' : '.';
		}
		console.log(String(yy).padStart(4), row);
	}
});
