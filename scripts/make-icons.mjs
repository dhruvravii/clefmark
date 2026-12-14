// Renders the PNG app icons from static/icon.svg.  Usage: node scripts/make-icons.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { Resvg } from '@resvg/resvg-js';

const svg = readFileSync(new URL('../static/icon.svg', import.meta.url), 'utf8');
for (const [name, size] of [['icon-192.png', 192], ['icon-512.png', 512], ['apple-touch-icon.png', 180]]) {
	const png = new Resvg(svg, { fitTo: { mode: 'width', value: size }, font: { loadSystemFonts: true } }).render().asPng();
	writeFileSync(new URL(`../static/${name}`, import.meta.url), png);
}
