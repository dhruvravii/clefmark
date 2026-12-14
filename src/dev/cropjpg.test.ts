// Dev tool: crop/zoom any PNG/JPEG.  IMG=... OUT=... CROP=x,y,w,h ZOOM=4 npm run overlay -- -t cropjpg
import { readFileSync, writeFileSync } from 'node:fs';
import { Resvg } from '@resvg/resvg-js';
import { it } from 'vitest';
it('cropjpg', () => {
	if (!process.env.CROP) return;
	const [x, y, w, h] = process.env.CROP.split(',').map(Number);
	const z = Number(process.env.ZOOM ?? 1);
	const b = readFileSync(process.env.IMG!);
	const mime = b[0] === 0x89 ? 'image/png' : 'image/jpeg';
	const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w * z}" height="${h * z}" viewBox="${x} ${y} ${w} ${h}"><image href="data:${mime};base64,${b.toString('base64')}"/></svg>`;
	writeFileSync(process.env.OUT!, new Resvg(svg, { background: 'white' }).render().asPng());
});
