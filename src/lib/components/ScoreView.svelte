<script lang="ts">
	import type { Analysis } from '#lib/omr/analyze.ts';
	import { CLEFS, LETTER_COLOURS, labelFor, pitchAt, type Clef } from '#lib/omr/pitch.ts';
	import type { Settings } from '#lib/settings.svelte.ts';

	interface Props {
		analysis: Analysis;
		/** Clef per staff (the detected one unless the user changed it). */
		clefs: Clef[];
		labelled: boolean;
		settings: Settings;
		key: number;
		onclef: (staff: number, clef: Clef) => void;
	}

	let { analysis, clefs, labelled, settings, key, onclef }: Props = $props();

	let canvas: HTMLCanvasElement | undefined = $state();
	let scroller: HTMLDivElement | undefined = $state();
	let zoom = $state(1);
	let revealed = $state(new Set<number>());

	const W = $derived(analysis.image.width);
	const H = $derived(analysis.image.height);
	const spacing = $derived(analysis.staves.length ? analysis.staves[0].spacing : 20);

	// Paint the (straightened) page.
	$effect(() => {
		if (!canvas) return;
		const { width, height, data } = analysis.image;
		canvas.width = width;
		canvas.height = height;
		const rgba = new ImageData(width, height);
		for (let i = 0, j = 0; i < data.length; i++, j += 4) {
			rgba.data[j] = rgba.data[j + 1] = rgba.data[j + 2] = data[i];
			rgba.data[j + 3] = 255;
		}
		canvas.getContext('2d')!.putImageData(rgba, 0, 0);
	});

	// New page: start zoomed so staff lines are a comfortable distance apart on screen, and
	// hide quiz answers again.
	$effect(() => {
		void analysis;
		revealed = new Set();
		if (!scroller) return;
		const fit = scroller.clientWidth / W;
		zoom = clamp(11 / (spacing * fit), 1, 4);
		scroller.scrollTo(0, 0);
	});

	const notes = $derived(
		analysis.notes.map((n, i) => {
			const staff = analysis.staves[n.staff];
			const pitch = pitchAt(clefs[n.staff] ?? staff.clef, n.step, key, n.alter);
			return { i, x: n.x, y: n.y, d: staff.spacing, pitch, text: labelFor(pitch, settings.labels) };
		})
	);

	/**
	 * Names of every line and space (plus the first ledger line each way), in two staggered
	 * columns — lines on the left, spaces on the right — so neighbours don't collide. Placed in
	 * the page margin when there's room, otherwise over the start of the staff.
	 */
	function guides(staffIndex: number) {
		const staff = analysis.staves[staffIndex];
		const d = staff.spacing;
		const clef = clefs[staffIndex] ?? staff.clef;
		const width = 2.4 * d;
		const x = staff.x0 > width + 0.4 * d ? staff.x0 - width - 0.3 * d : staff.x0;
		const items = [];
		for (let step = -2; step <= 10; step++) {
			const pitch = pitchAt(clef, step, key);
			const line = step % 2 === 0;
			items.push({
				step,
				line,
				x: x + (line ? 0.65 : 1.75) * d,
				y: staff.lines[4] - (step * d) / 2,
				text: labelFor(pitch, settings.labels === 'octave' ? 'letter' : settings.labels),
				colour: settings.colours ? LETTER_COLOURS[pitch.letter] : undefined
			});
		}
		return { x, width, top: staff.lines[0] - 1.6 * d, height: 7.2 * d, items };
	}

	const CLEF_GLYPH: Record<Clef, string> = { treble: '𝄞', bass: '𝄢', alto: '𝄡' };

	function cycleClef(staff: number) {
		const cur = clefs[staff] ?? analysis.staves[staff].clef;
		onclef(staff, CLEFS[(CLEFS.indexOf(cur) + 1) % CLEFS.length]);
	}

	function reveal(i: number) {
		if (!settings.quiz) return;
		const next = new Set(revealed);
		if (next.has(i)) next.delete(i);
		else next.add(i);
		revealed = next;
	}

	function clamp(v: number, lo: number, hi: number) {
		return Math.min(hi, Math.max(lo, v));
	}

	export function zoomBy(factor: number) {
		setZoom(zoom * factor, scroller!.clientWidth / 2, scroller!.clientHeight / 2);
	}

	/** Quiz mode: true once every label has been revealed. */
	export const allRevealed = () => revealed.size === notes.length;

	export function revealAll(show: boolean) {
		revealed = show ? new Set(notes.map((n) => n.i)) : new Set();
	}

	/** Zooms keeping the point at (cx, cy) in the viewport fixed. */
	function setZoom(z: number, cx: number, cy: number) {
		if (!scroller) return;
		z = clamp(z, 1, 6);
		const ratio = z / zoom;
		const left = (scroller.scrollLeft + cx) * ratio - cx;
		const top = (scroller.scrollTop + cy) * ratio - cy;
		zoom = z;
		requestAnimationFrame(() => scroller?.scrollTo(left, top));
	}

	// Two-finger pinch zooms the score only (the toolbar stays put).
	let pinch: { dist: number; zoom: number } | null = null;
	const touchDist = (t: TouchList) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
	function ontouchstart(e: TouchEvent) {
		if (e.touches.length === 2) pinch = { dist: touchDist(e.touches), zoom };
	}
	function ontouchmove(e: TouchEvent) {
		if (!pinch || e.touches.length !== 2 || !scroller) return;
		e.preventDefault();
		const rect = scroller.getBoundingClientRect();
		const cx = (e.touches[0].clientX + e.touches[1].clientX) / 2 - rect.left;
		const cy = (e.touches[0].clientY + e.touches[1].clientY) / 2 - rect.top;
		setZoom((pinch.zoom * touchDist(e.touches)) / pinch.dist, cx, cy);
	}
	function ontouchend(e: TouchEvent) {
		if (e.touches.length < 2) pinch = null;
	}
	// Desktop: ctrl/⌘ + wheel (and trackpad pinch, which arrives as ctrl+wheel).
	function onwheel(e: WheelEvent) {
		if (!e.ctrlKey && !e.metaKey) return;
		e.preventDefault();
		const rect = scroller!.getBoundingClientRect();
		setZoom(zoom * Math.exp(-e.deltaY * 0.01), e.clientX - rect.left, e.clientY - rect.top);
	}

	$effect(() => {
		if (!scroller) return;
		// Non-passive so pinch/wheel can stop the browser zooming the whole app.
		const opts = { passive: false };
		scroller.addEventListener('touchmove', ontouchmove, opts);
		scroller.addEventListener('wheel', onwheel, opts);
		return () => {
			scroller?.removeEventListener('touchmove', ontouchmove);
			scroller?.removeEventListener('wheel', onwheel);
		};
	});
</script>

<div class="scroller" role="region" aria-label="Score" bind:this={scroller} {ontouchstart} {ontouchend}>
	<div class="page" style:width="{zoom * 100}%">
		<canvas bind:this={canvas} aria-label="Sheet music"></canvas>
		<svg viewBox="0 0 {W} {H}" class:labelled aria-hidden={!labelled}>
			{#if labelled}
				{#if settings.guides}
					{#each analysis.staves as staff, si (si)}
						{@const d = staff.spacing}
						{@const g = guides(si)}
						<g class="guide">
							<rect x={g.x} y={g.top} width={g.width} height={g.height} rx={0.4 * d} />
							{#each g.items as item (item.step)}
								{#if item.line}
									<line x1={g.x + 0.15 * d} x2={g.x + g.width - 0.15 * d} y1={item.y} y2={item.y} />
								{/if}
								<text x={item.x} y={item.y} font-size={(settings.labels === 'solfege' ? 0.55 : 0.8) * d} class:line={item.line} fill={item.colour}>
									{item.text}
								</text>
							{/each}
						</g>
					{/each}
				{/if}

				{#each notes as n (n.i)}
					{@const hidden = settings.quiz && !revealed.has(n.i)}
					{@const w = Math.max(1.3, 0.5 * n.text.length + 0.55) * n.d}
					{@const h = 1.25 * n.d}
					<g
						class="label"
						class:hidden
						role="button"
						tabindex="-1"
						onclick={() => reveal(n.i)}
						onkeydown={(e) => e.key === 'Enter' && reveal(n.i)}
					>
						<rect
							x={n.x - w / 2}
							y={n.y - h / 2}
							width={w}
							height={h}
							rx={h / 2}
							fill={hidden ? undefined : settings.colours ? LETTER_COLOURS[n.pitch.letter] : 'var(--accent)'}
						/>
						<text x={n.x} y={n.y} font-size={0.92 * n.d}>{hidden ? '?' : n.text}</text>
					</g>
				{/each}

				{#each analysis.staves as staff, si (si)}
					{@const d = staff.spacing}
					{@const clef = clefs[si] ?? staff.clef}
					<g
						class="clef"
						role="button"
						tabindex="-1"
						onclick={() => cycleClef(si)}
						onkeydown={(e) => e.key === 'Enter' && cycleClef(si)}
					>
						<title>Clef: {clef} — tap to change</title>
						<rect x={staff.x0 - 0.2 * d} y={staff.lines[0] - 2.6 * d} width={4.6 * d} height={1.6 * d} rx={0.8 * d} />
						<text x={staff.x0 + 2.1 * d} y={staff.lines[0] - 1.8 * d} font-size={0.85 * d}>
							{CLEF_GLYPH[clef]} {clef}
						</text>
					</g>
				{/each}
			{/if}
		</svg>
	</div>
</div>

<style>
	.scroller {
		position: relative;
		overflow: auto;
		height: 100%;
		background: var(--paper-bg);
		-webkit-overflow-scrolling: touch;
		touch-action: pan-x pan-y;
	}
	.page {
		position: relative;
		margin: 0 auto;
		min-width: 100%;
	}
	canvas {
		display: block;
		width: 100%;
		height: auto;
	}
	svg {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		pointer-events: none;
		overflow: visible;
	}
	svg.labelled {
		pointer-events: auto;
	}
	text {
		text-anchor: middle;
		dominant-baseline: central;
		font-family: var(--font);
		font-weight: 700;
		user-select: none;
		-webkit-user-select: none;
	}
	.label {
		cursor: pointer;
	}
	.label rect {
		stroke: #fff;
		stroke-width: 1.5;
		paint-order: stroke;
	}
	.label text {
		fill: #fff;
	}
	.label.hidden rect {
		fill: #9a9184;
	}
	.guide rect {
		fill: rgb(255 255 255 / 0.92);
		stroke: #d8d0c2;
	}
	.guide line {
		stroke: #d8d0c2;
		stroke-width: 1;
	}
	.guide text {
		fill: #6b6357;
		font-weight: 600;
		paint-order: stroke;
		stroke: rgb(255 255 255 / 0.95);
		stroke-width: 3;
	}
	.clef {
		cursor: pointer;
	}
	.clef rect {
		fill: rgb(255 255 255 / 0.92);
		stroke: var(--accent);
		stroke-width: 1.5;
	}
	.clef text {
		fill: var(--accent);
		font-weight: 600;
		text-transform: capitalize;
	}
</style>
