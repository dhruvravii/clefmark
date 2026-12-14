// Dev tool: crop/zoom a PNG.  IMG=in.png OUT=out.png CROP=x,y,w,h ZOOM=2 npm run overlay
import { readFileSync, writeFileSync } from 'node:fs';
import { Resvg } from '@resvg/resvg-js';
import { it } from 'vitest';
it('crop', () => {
	if (!process.env.CROP) return;
	const [x, y, w, h] = process.env.CROP.split(',').map(Number);
	const z = Number(process.env.ZOOM ?? 1);
	const b64 = readFileSync(process.env.IMG!).toString('base64');
	const full = `<svg xmlns="http://www.w3.org/2000/svg" width="${w * z}" height="${h * z}" viewBox="${x} ${y} ${w} ${h}"><image href="data:image/png;base64,${b64}"/></svg>`;
	writeFileSync(process.env.OUT!, new Resvg(full, { background: 'white' }).render().asPng());
});
