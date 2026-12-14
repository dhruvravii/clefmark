// Generates engraved test pages with known note positions, so the detector can be scored.
// Usage: npm run fixtures   (writes test-fixtures/<name>.png + <name>.json)
import { mkdirSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { Resvg } from '@resvg/resvg-js';
import createVerovioModule from 'verovio/wasm';
import { VerovioToolkit } from 'verovio/esm';

const OUT = new URL('../test-fixtures/', import.meta.url);
mkdirSync(OUT, { recursive: true });

const PIECES = {
	'treble-scale': {
		width: 2000,
		key: 0,
		abc: `X:1\nT:Scale\nM:4/4\nL:1/4\nK:C\nCDEF|GABc|defg|abc'2|]\nA,B,CD|EFGA|Bcde|f2e2|]`
	},
	'bass-melody': {
		width: 1800,
		key: -1,
		abc: `X:1\nT:Bass\nM:3/4\nL:1/4\nK:F clef=bass\nF,,G,,A,,|B,,C,D,|E,F,G,|A,B,C|D3|]\nC,E,G,|F,A,C|B,,D,F,|C,3|]`
	},
	'grand-staff': {
		width: 2400,
		key: 3,
		mei: mei('3s', [
			{
				clef: 'G',
				measures: [
					'd5:8 e5:8 f5:8 g5:8 a5:8 b5:8 c6:8 d6:8',
					'[d5 f5]:4 [c5 e5]:4 [b4 d5]:2',
					'a3:8 b3:8 c4:8 d4:8 e4:8 f4:8 g4:8 a4:8',
					'[c4 e4 g4]:2 [d4 f4 a4]:2',
					'f5:8 e5:8 d5:8 c5:8 b4:8 a4:8 g4:8 f4:8',
					'e4:1'
				]
			},
			{
				clef: 'F',
				measures: [
					'd2:8 f2:8 a2:8 d3:8 f3:8 a3:8 d4:8 f4:8',
					'd3:2 a2:2',
					'g2:8 b2:8 d3:8 g3:8 b3:8 d4:8 g4:8 b4:8',
					'c3:4 e3:4 d3:2',
					'd3:8 f3:8 a3:8 d4:8 a3:8 f3:8 d3:8 a2:8',
					'd2:1'
				]
			}
		])
	},
	// In-bar sharps, flats and naturals: carried to later notes on the same line/space until the
	// barline, cancelling the key signature, in chords, and in both clefs.
	accidentals: {
		width: 2400,
		key: -1,
		mei: mei('1f', [
			{
				clef: 'G',
				measures: [
					'fs4:4 g4:4 f4:4 bn4:4',
					'b4:4 cs5:4 c5:4 cn5:4',
					'[e4 gs4 b4]:2 bf4:4 b4:4',
					'en5:4 ef5:4 e5:4 bs4:4',
					'f4:8 fs4:8 a4:8 af4:8 a4:4 an4:4',
					'b4:1'
				]
			},
			{
				clef: 'F',
				measures: [
					'cs3:4 d3:4 c3:4 c3:4',
					'bn2:4 b2:4 ef3:4 e3:4',
					'e2:2 [g2 bn2 ds3]:2',
					'fs2:4 f2:4 gf2:4 g2:4',
					'a2:4 an2:4 b2:2',
					'f2:1'
				]
			}
		])
	},
	// Like a typical pop piano arrangement: two sharps, 4/4, stacked half- and whole-note chords
	// in the right hand over a walking bass with ledger lines.
	'hollow-chords': {
		width: 2400,
		key: 2,
		mei: mei('2s', [
			{
				clef: 'G',
				measures: [
					'[e4 g4 b4]:2 [a4 c5 e5]:2',
					'[a4 c5 e5 g5]:2 [b4 d5 f5]:2',
					'[g4 b4 d5]:1',
					'[d4 f4 a4 c5]:2 [e4 g4 b4]:2',
					'[a3 c4 e4]:2 [g4 b4 d5 f5]:2',
					'[a4 c5 e5]:1'
				]
			},
			{
				clef: 'F',
				measures: [
					'e2:4 f2:4 g2:4 b2:4',
					'a2:4 g2:4 d2:2',
					'e2:4 f2:4 g2:4 b2:4',
					'a2:4 g2:4 d2:2',
					'[b1 b2]:2 [e2 e3]:2',
					'[g1 g2]:1'
				]
			}
		])
	},
	'dense-eighths': {
		width: 1800,
		key: -2,
		abc: `X:1\nT:Eighths\nM:2/4\nL:1/16\nK:Bb\nBcde fgab|c'bag fedc|B,DFB dfbd'|(3cde (3fga b4|]\nGABc dcBA|G,B,DG BGDB,|G,8|]`
	}
};

/** Minimal MEI writer: one staff per entry, notes as `pitchOctave:dur`, chords in [ ]. */
function mei(keySig, staves) {
	// Pitch tokens: letter, optional s/f/n (sharp/flat/natural), octave — e.g. fs4, bf3, c5.
	const note = (p, dur) => {
		const [, pname, accid, oct] = p.match(/([a-g])([sfn]?)(\d)/);
		return `<note pname="${pname}" oct="${oct}"${accid ? ` accid="${accid}"` : ''}${dur ? ` dur="${dur}"` : ''}/>`;
	};
	const layer = (m) =>
		[...m.matchAll(/\[([^\]]+)\]:(\d+)|([a-g][sfn]?\d):(\d+)/g)]
			.map((t) =>
				t[1] ? `<chord dur="${t[2]}">${t[1].split(' ').map((p) => note(p)).join('')}</chord>` : note(t[3], t[4])
			)
			.join('');
	const defs = staves
		.map((s, i) => `<staffDef n="${i + 1}" lines="5" clef.shape="${s.clef}" clef.line="${s.clef === 'G' ? 2 : 4}"/>`)
		.join('');
	const measures = staves[0].measures
		.map(
			(_, mi) =>
				`<measure n="${mi + 1}">${staves.map((s, i) => `<staff n="${i + 1}"><layer n="1">${layer(s.measures[mi])}</layer></staff>`).join('')}</measure>`
		)
		.join('');
	return `<?xml version="1.0"?><mei xmlns="http://www.music-encoding.org/ns/mei" meiversion="5.0"><music><body><mdiv><score><scoreDef key.sig="${keySig}" meter.count="4" meter.unit="4"><staffGrp symbol="brace">${defs}</staffGrp></scoreDef><section>${measures}</section></score></mdiv></body></music></mei>`;
}

const tk = new VerovioToolkit(await createVerovioModule());

for (const [name, piece] of Object.entries(PIECES)) {
	tk.setOptions({
		inputFrom: piece.mei ? 'mei' : 'abc',
		pageWidth: 2100,
		pageHeight: 2970,
		scale: 40,
		adjustPageHeight: true,
		footer: 'none',
		header: 'none'
	});
	tk.loadData(piece.mei ?? piece.abc);
	const svg = tk.renderToSVG(1);

	const vb = svg.match(/class="definition-scale"[^>]*viewBox="0 0 (\d+) (\d+)"/);
	const margin = svg.match(/class="page-margin" transform="translate\((\d+),\s*(\d+)\)"/);
	if (!vb || !margin) throw new Error(`${name}: unexpected SVG structure`);
	const k = piece.width / Number(vb[1]);
	const [mx, my] = [Number(margin[1]), Number(margin[2])];

	// Truth is the sounding pitch as a reader works it out: the key signature, overridden by an
	// accidental drawn before the note, which also carries to later notes on the same line/space
	// in that staff until the barline.
	const KEY_ORDER = 'fcgdaeb';
	const keyAlter = (p) =>
		piece.key > 0 ? (KEY_ORDER.slice(0, piece.key).includes(p) ? 1 : 0) : KEY_ORDER.slice(7 + piece.key).includes(p) ? -1 : 0;
	const GLYPH_ALTER = { E262: 1, E260: -1, E261: 0 };
	const notes = [];
	let carried = new Map();
	const token =
		/class="(measure|staff)"|<g id="([^"]+)" class="note">\s*<g class="notehead">\s*<use xlink:href="#(E0A[0-9A-F])[^"]*" transform="translate\((-?\d+),\s*(-?\d+)\) scale\(([\d.]+)/g;
	let staff = 0;
	for (const m of svg.matchAll(token)) {
		if (m[1] === 'measure') {
			carried = new Map();
			staff = 0;
			continue;
		}
		if (m[1] === 'staff') {
			staff++;
			continue;
		}
		const attr = tk.getElementAttr(m[2]);
		// The note's accidental glyph, if one is drawn (it follows the notehead in the SVG).
		const body = svg.slice(m.index, svg.indexOf('class="note"', m.index + 20) >>> 0 || undefined);
		const glyph = body.match(/class="accid">\s*<use xlink:href="#(E26[012])/)?.[1];
		const slot = `${staff}:${attr.pname}${attr.oct}`;
		if (glyph) carried.set(slot, GLYPH_ALTER[glyph]);
		const alter = carried.get(slot) ?? keyAlter(attr.pname);
		// Notehead glyphs are ~300 units wide with their origin at the left edge, vertically centred.
		const halfWidth = (m[3] === 'E0A2' ? 210 : 157) * Number(m[6]);
		notes.push({
			x: Math.round((Number(m[4]) + halfWidth + mx) * k),
			y: Math.round((Number(m[5]) + my) * k),
			pitch: `${attr.pname.toUpperCase()}${alter === 1 ? '♯' : alter === -1 ? '♭' : ''}${attr.oct}`
		});
	}

	const img = new Resvg(svg, { fitTo: { mode: 'width', value: piece.width }, background: 'white' }).render();
	writeFileSync(new URL(`${name}.png`, OUT), img.asPng());
	// Raw RGBA alongside the PNG so tests don't need an image decoder.
	writeFileSync(new URL(`${name}.rgba.gz`, OUT), gzipSync(img.pixels));
	const truth = { width: img.width, height: img.height, notes };
	writeFileSync(new URL(`${name}.json`, OUT), JSON.stringify(truth, null, 1));
	console.log(`${name}: ${notes.length} notes`);
}
