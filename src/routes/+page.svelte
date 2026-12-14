<script lang="ts">
	import { asset } from '$app/paths';
	import { onMount } from 'svelte';
	import ScoreView from '#lib/components/ScoreView.svelte';
	import { openFile, type PageSource } from '#lib/load.ts';
	import type { Analysis } from '#lib/omr/analyze.ts';
	import { analyzeInWorker } from '#lib/omr/client.ts';
	import { KEYS, type Clef } from '#lib/omr/pitch.ts';
	import { persistSettings, settings } from '#lib/settings.svelte.ts';
	import { loadLastFile, saveLastFile } from '#lib/storage.ts';

	let fileName = $state('');
	let source: PageSource | null = null;
	let pageCount = $state(0);
	let page = $state(0);
	let analysis = $state.raw<Analysis | null>(null);
	let clefs: Clef[] = $state([]);
	let busy = $state('');
	let error = $state('');
	let labelled = $state(false);
	let showSettings = $state(false);
	let view: ScoreView | undefined = $state();
	let fileInput: HTMLInputElement;
	/** Analyses per page, so flipping back and forth is instant. */
	const cache = new Map<number, Analysis>();

	const key = $derived(settings.key ?? analysis?.key ?? 0);
	const keyLabel = $derived(KEYS.find((k) => k.value === key)?.label ?? '');

	/** The open file, kept so the current page can be remembered with it. */
	let currentFile: Blob | null = null;

	async function open(file: Blob, name: string, startPage = 0) {
		currentFile = file;
		error = '';
		busy = 'Opening…';
		cache.clear();
		try {
			source = await openFile(file, name);
			fileName = name;
			pageCount = source.count;
			await showPage(Math.min(startPage, source.count - 1));
			saveLastFile({ name, blob: file, page });
		} catch (e) {
			console.error(e);
			error = `Couldn't open that file. ${e instanceof Error ? e.message : ''}`;
			busy = '';
		}
	}

	async function showPage(i: number) {
		if (!source) return;
		page = i;
		let result = cache.get(i);
		if (!result) {
			busy = pageCount > 1 ? `Reading page ${i + 1}…` : 'Reading the music…';
			const pixels = await source.render(i);
			result = await analyzeInWorker(pixels);
			cache.set(i, result);
		}
		if (page !== i) return;
		analysis = result;
		clefs = result.staves.map((s) => s.clef);
		busy = '';
	}

	function goTo(i: number) {
		if (!source || i < 0 || i >= pageCount || busy) return;
		showPage(i).then(() => currentFile && saveLastFile({ name: fileName, blob: currentFile, page: i }));
	}

	function onpick(e: Event) {
		const file = (e.currentTarget as HTMLInputElement).files?.[0];
		if (!file) return;
		labelled = false;
		open(file, file.name);
		(e.currentTarget as HTMLInputElement).value = '';
	}

	async function trySample() {
		const res = await fetch(asset('sample.png'));
		await open(await res.blob(), 'Sample: piano piece');
		labelled = true;
	}

	function setClef(staff: number, clef: Clef) {
		clefs[staff] = clef;
	}

	function onkeydown(e: KeyboardEvent) {
		if (!analysis || e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
		if (e.key === ' ' || e.key === 'l') {
			e.preventDefault();
			labelled = !labelled;
		} else if (e.key === 'ArrowRight' && pageCount > 1) goTo(page + 1);
		else if (e.key === 'ArrowLeft' && pageCount > 1) goTo(page - 1);
	}

	onMount(async () => {
		const last = await loadLastFile();
		if (last && !source) await open(last.blob, last.name, last.page);
	});

	$effect(() => {
		void JSON.stringify(settings);
		persistSettings();
	});
</script>

<svelte:window {onkeydown} />

<input
	bind:this={fileInput}
	type="file"
	accept="image/*,application/pdf,.pdf"
	onchange={onpick}
	hidden
/>

<div class="app">
	<header class="top">
		<div class="title">
			<strong>Clefmark</strong>
			{#if fileName}<span class="file" title={fileName}>{fileName}</span>{/if}
		</div>
		{#if pageCount > 1}
			<div class="pager">
				<button class="icon" onclick={() => goTo(page - 1)} disabled={page === 0 || !!busy} aria-label="Previous page">‹</button>
				<span>{page + 1} / {pageCount}</span>
				<button class="icon" onclick={() => goTo(page + 1)} disabled={page === pageCount - 1 || !!busy} aria-label="Next page">›</button>
			</div>
		{/if}
		<button class="btn" onclick={() => fileInput.click()}>Open</button>
	</header>

	<main>
		{#if analysis}
			<ScoreView bind:this={view} {analysis} {clefs} {labelled} {settings} {key} onclef={setClef} />
		{:else if !busy}
			<div class="empty">
				<!-- The treble clef's line notes, E G B D F, labelled the way the app labels them. -->
				<svg class="hero" viewBox="0 0 240 92" aria-hidden="true">
					{#each [0, 1, 2, 3, 4] as i (i)}
						<line x1="0" x2="240" y1={14 + i * 16} y2={14 + i * 16} />
					{/each}
					{#each [['E', '#a67c00'], ['G', '#00838f'], ['B', '#8e24aa'], ['D', '#e66a00'], ['F', '#2e7d32']] as [letter, colour], i (letter)}
						<rect x={22 + i * 42} y={78 - i * 16 - 11} width="30" height="22" rx="11" fill={colour} />
						<text x={37 + i * 42} y={78 - i * 16}>{letter}</text>
					{/each}
				</svg>
				<h1>Read the notes, then check yourself.</h1>
				<p>Open a photo, screenshot or PDF of sheet music. Clefmark finds the notes and can label each one with its name: switch between the plain music and the labels whenever you like.</p>
				<button class="btn big" onclick={() => fileInput.click()}>Open sheet music</button>
				<button class="btn ghost" onclick={trySample}>Try a sample</button>
				<p class="hint">Works best with printed music photographed straight on, in good light.</p>
			</div>
		{/if}

		{#if busy}
			<div class="busy" role="status"><span class="spinner"></span>{busy}</div>
		{/if}
		{#if error}
			<div class="toast error" role="alert">{error}</div>
		{:else if analysis && !busy && analysis.staves.length === 0}
			<div class="toast" role="status">
				No staff lines found. Try a closer, straighter photo with the page filling the frame.
			</div>
		{/if}
	</main>

	{#if analysis}
		<footer class="bottom">
			<div class="status">
				{analysis.notes.length} notes · {analysis.staves.length} staves · Key: {keyLabel}{settings.key === null ? ' (detected)' : ''}
			</div>
			<div class="controls">
				<div class="seg" role="tablist" aria-label="View">
					<button role="tab" aria-selected={!labelled} class:on={!labelled} onclick={() => (labelled = false)}>Notes</button>
					<button role="tab" aria-selected={labelled} class:on={labelled} onclick={() => (labelled = true)}>Labels</button>
				</div>
				{#if labelled && settings.quiz}
					<button class="btn small ghost" onclick={() => view?.revealAll(!view.allRevealed())}>
						{view?.allRevealed() ? 'Hide' : 'Reveal'}
					</button>
				{/if}
				<div class="spacer"></div>
				<button class="icon" onclick={() => view?.zoomBy(1 / 1.4)} aria-label="Zoom out">−</button>
				<button class="icon" onclick={() => view?.zoomBy(1.4)} aria-label="Zoom in">+</button>
				<button class="icon" onclick={() => (showSettings = true)} aria-label="Settings">⚙︎</button>
			</div>
		</footer>
	{/if}
</div>

{#if showSettings}
	<div class="sheet-backdrop" role="presentation" onclick={() => (showSettings = false)}></div>
	<div class="sheet" role="dialog" aria-modal="true" aria-label="Settings">
		<div class="sheet-head">
			<h2>Settings</h2>
			<button class="btn small" onclick={() => (showSettings = false)}>Done</button>
		</div>

		<label class="row">
			<span>Label notes as</span>
			<select bind:value={settings.labels}>
				<option value="letter">Letters (C D E)</option>
				<option value="octave">Letters + octave (C4)</option>
				<option value="solfege">Do Re Mi</option>
			</select>
		</label>

		<label class="row">
			<span>Key signature</span>
			<select
				value={settings.key === null ? 'auto' : String(settings.key)}
				onchange={(e) => {
					const v = e.currentTarget.value;
					settings.key = v === 'auto' ? null : Number(v);
				}}
			>
				<option value="auto">Auto{analysis ? ` (${KEYS.find((k) => k.value === analysis?.key)?.label})` : ''}</option>
				{#each KEYS as k (k.value)}
					<option value={String(k.value)}>{k.label}</option>
				{/each}
			</select>
		</label>

		<label class="row check">
			<input type="checkbox" bind:checked={settings.colours} />
			<span>Colour labels by note<small>Each letter gets its own colour (C red … B purple).</small></span>
		</label>
		<label class="row check">
			<input type="checkbox" bind:checked={settings.guides} />
			<span>Line &amp; space names<small>Show what every line and space is, at the start of each staff.</small></span>
		</label>
		<label class="row check">
			<input type="checkbox" bind:checked={settings.quiz} />
			<span>Quiz mode<small>Labels start hidden. Name the note, then tap it to check.</small></span>
		</label>

		<p class="hint">Wrong clef on a staff? In Labels view, tap the clef badge above it to switch between treble, bass and alto.</p>
		<p class="hint">Sharps, flats and naturals written in a bar apply to that note and to later notes on the same line or space until the barline, just as when you play.</p>
	</div>
{/if}

<style>
	.app {
		display: grid;
		grid-template-rows: auto 1fr auto;
		grid-template-columns: minmax(0, 1fr);
		height: 100dvh;
		overflow: hidden;
	}
	.top {
		display: flex;
		align-items: center;
		gap: 10px;
		padding: calc(var(--safe-top) + 8px) 16px 8px;
		background: var(--surface);
		border-bottom: 1px solid var(--line);
	}
	.title {
		flex: 1;
		min-width: 0;
		display: flex;
		align-items: baseline;
		gap: 10px;
	}
	.title strong {
		font-size: 1.1rem;
		letter-spacing: -0.01em;
	}
	.file {
		color: var(--ink-3);
		font-size: 0.85rem;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.pager {
		display: flex;
		align-items: center;
		gap: 4px;
		font-variant-numeric: tabular-nums;
		font-size: 0.9rem;
		color: var(--ink-2);
	}
	main {
		position: relative;
		min-height: 0;
		overflow: hidden;
	}
	.bottom {
		background: var(--surface);
		border-top: 1px solid var(--line);
		padding: 6px 12px calc(var(--safe-bottom) + 8px);
	}
	.status {
		font-size: 0.75rem;
		color: var(--ink-3);
		text-align: center;
		margin-bottom: 6px;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.controls {
		display: flex;
		align-items: center;
		gap: 5px;
		min-width: 0;
	}
	.controls > * {
		flex: none;
	}
	.controls .spacer {
		flex: 1;
	}
	.spacer {
		flex: 1;
	}
	.seg {
		display: inline-flex;
		background: var(--surface-2);
		border-radius: 999px;
		padding: 3px;
	}
	.seg button {
		border: 0;
		background: none;
		padding: 9px 14px;
		border-radius: 999px;
		font-weight: 600;
		color: var(--ink-2);
		min-height: 40px;
	}
	.seg button.on {
		background: var(--accent);
		color: var(--accent-ink);
		box-shadow: var(--shadow);
	}
	.btn {
		border: 0;
		background: var(--accent);
		color: var(--accent-ink);
		padding: 9px 16px;
		border-radius: 999px;
		font-weight: 600;
		min-height: 40px;
	}
	.btn.small {
		padding: 6px 12px;
		min-height: 34px;
		font-size: 0.9rem;
	}
	.btn.big {
		font-size: 1.1rem;
		padding: 14px 28px;
	}
	.btn.ghost {
		background: transparent;
		color: var(--accent);
		box-shadow: inset 0 0 0 1.5px var(--accent);
	}
	.icon {
		border: 0;
		background: var(--surface-2);
		width: 38px;
		height: 38px;
		border-radius: 50%;
		font-size: 1.25rem;
		line-height: 1;
		color: var(--ink);
	}
	.icon:disabled {
		opacity: 0.4;
	}
	.empty {
		max-width: 480px;
		margin: 0 auto;
		padding: 32px 16px;
		display: flex;
		flex-direction: column;
		align-items: center;
		text-align: center;
		gap: 12px;
		height: 100%;
		overflow: auto;
	}
	.empty h1 {
		font-size: 1.5rem;
		margin: 8px 0 0;
	}
	.empty p {
		color: var(--ink-2);
		margin: 0;
	}
	.hint {
		font-size: 0.85rem;
		color: var(--ink-3) !important;
	}
	.hero {
		width: 240px;
		height: 92px;
	}
	.hero line {
		stroke: var(--ink-3);
		stroke-width: 1.2;
	}
	.hero text {
		fill: #fff;
		font-weight: 700;
		font-size: 13px;
		text-anchor: middle;
		dominant-baseline: central;
	}
	.busy {
		position: absolute;
		inset: 0;
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 10px;
		background: color-mix(in srgb, var(--bg) 70%, transparent);
		color: var(--ink-2);
		font-weight: 600;
	}
	.spinner {
		width: 18px;
		height: 18px;
		border-radius: 50%;
		border: 2.5px solid var(--line);
		border-top-color: var(--accent);
		animation: spin 0.8s linear infinite;
	}
	@keyframes spin {
		to {
			transform: rotate(1turn);
		}
	}
	.toast {
		position: absolute;
		left: 16px;
		right: 16px;
		bottom: 16px;
		background: var(--warn-soft);
		color: var(--ink);
		padding: 12px 14px;
		border-radius: var(--radius-sm);
		box-shadow: var(--shadow);
		font-size: 0.9rem;
	}
	.toast.error {
		background: var(--bad-soft);
	}
	.sheet-backdrop {
		position: fixed;
		inset: 0;
		background: rgb(0 0 0 / 0.35);
		z-index: 10;
	}
	.sheet {
		position: fixed;
		left: 0;
		right: 0;
		bottom: 0;
		z-index: 11;
		max-height: 85dvh;
		overflow: auto;
		background: var(--surface);
		border-radius: 18px 18px 0 0;
		padding: 16px 16px calc(var(--safe-bottom) + 20px);
		max-width: 560px;
		margin: 0 auto;
		box-shadow: 0 -4px 24px rgb(0 0 0 / 0.15);
	}
	.sheet-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		margin-bottom: 8px;
	}
	.sheet-head h2 {
		margin: 0;
	}
	.row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		padding: 12px 0;
		border-bottom: 1px solid var(--line);
	}
	.row select {
		max-width: 60%;
		padding: 6px 8px;
		border-radius: var(--radius-sm);
		border: 1px solid var(--line);
		background: var(--surface-2);
	}
	.row.check {
		justify-content: flex-start;
		align-items: flex-start;
	}
	.row.check input {
		width: 22px;
		height: 22px;
		margin: 2px 0 0;
		accent-color: var(--accent);
		flex: none;
	}
	.row small {
		display: block;
		color: var(--ink-3);
		font-size: 0.82rem;
	}
	.sheet .hint {
		margin: 12px 0 0;
	}
</style>
