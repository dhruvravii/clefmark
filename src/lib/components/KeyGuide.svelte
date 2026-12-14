<script lang="ts">
	import { LETTER_COLOURS, MAJOR, MINOR, keyLetters, type Letter } from '#lib/omr/pitch.ts';

	interface Props {
		/** The key in use for the open piece (+n sharps / -n flats), if any. */
		current: number | null;
	}

	let { current }: Props = $props();

	const KEYS = [0, 1, 2, 3, 4, 5, 6, 7, -1, -2, -3, -4, -5, -6, -7];

	/** Staff step (half-spaces above the bottom line) of each accidental, treble clef. */
	const SHARP_STEPS: Record<Letter, number> = { F: 8, C: 5, G: 9, D: 6, A: 3, E: 7, B: 4 };
	const FLAT_STEPS: Record<Letter, number> = { B: 4, E: 7, A: 3, D: 6, G: 2, C: 5, F: 1 };

	const sign = (key: number) => (key > 0 ? '♯' : '♭');
	const count = (key: number) => (key === 0 ? 'No sharps or flats' : `${Math.abs(key)} ${key > 0 ? 'sharp' : 'flat'}${Math.abs(key) > 1 ? 's' : ''}`);
	const names = (key: number) => `${MAJOR[key + 7]} major · ${MINOR[key + 7]} minor`;

	function summary(key: number): string {
		if (key === 0) return 'Every note is natural unless a sharp or flat is written next to it.';
		const letters = keyLetters(key);
		const list = letters.length === 1 ? letters[0] : `${letters.slice(0, -1).join(', ')} and ${letters.at(-1)}`;
		return `Every ${list} is played ${key > 0 ? 'sharp' : 'flat'} (${letters.map((l) => l + sign(key)).join(' ')}), in every octave, unless a natural sign cancels it.`;
	}
</script>

{#snippet staff(key: number)}
	<svg viewBox="0 0 128 60" class="staff" aria-hidden="true">
		{#each [0, 1, 2, 3, 4] as i (i)}
			<line x1="0" x2="128" y1={12 + i * 8} y2={12 + i * 8} />
		{/each}
		<text x="2" y="48" class="clef">𝄞</text>
		{#each keyLetters(key) as letter, i (letter)}
			{@const step = key > 0 ? SHARP_STEPS[letter] : FLAT_STEPS[letter]}
			<text x={36 + i * 12} y={44 - step * 4 + (key < 0 ? -3 : 0)} class="acc" fill={LETTER_COLOURS[letter]}>{sign(key)}</text>
		{/each}
	</svg>
{/snippet}

<div class="guide">
	{#if current !== null}
		<section class="now">
			<h3>This piece</h3>
			<div class="row">
				{@render staff(current)}
				<div>
					<strong>{count(current)}</strong>
					<div class="muted">{names(current)}</div>
				</div>
			</div>
			<p>{summary(current)}</p>
		</section>
	{/if}

	<section>
		<h3>Reading a key signature</h3>
		<ul>
			<li>
				<strong>Sharps</strong> always come in the order <b>F C G D A E B</b>: "Father Charles Goes Down And Ends
				Battle". Two sharps means F♯ and C♯.
			</li>
			<li><strong>Flats</strong> are the same order backwards: <b>B E A D G C F</b>. Two flats means B♭ and E♭.</li>
			<li>
				<strong>Which major key?</strong> With sharps, go one note up from the last sharp (last sharp C♯ → D major). With
				flats, it's the second-to-last flat (B♭ E♭ → B♭ major); one flat is F major.
			</li>
			<li>
				Each signature is also a <strong>minor key</strong>, three semitones lower (D major and B minor share two sharps).
				The music's first and last chords usually tell you which.
			</li>
			<li>A ♯ ♭ or ♮ written in a bar overrides the key signature until the barline.</li>
		</ul>
	</section>

	<section>
		<h3>All key signatures</h3>
		<div class="grid">
			{#each KEYS as key (key)}
				<div class="key" class:current={key === current}>
					{@render staff(key)}
					<div class="label">
						<strong>{key === 0 ? 'None' : `${Math.abs(key)}${sign(key)}`}</strong>
						<span>{names(key)}</span>
						{#if key !== 0}<span class="letters">{keyLetters(key).map((l) => l + sign(key)).join(' ')}</span>{/if}
					</div>
				</div>
			{/each}
		</div>
	</section>
</div>

<style>
	.guide {
		display: flex;
		flex-direction: column;
		gap: 18px;
	}
	h3 {
		font-size: 1rem;
		margin: 0 0 8px;
	}
	section p,
	li {
		color: var(--ink-2);
		font-size: 0.92rem;
	}
	ul {
		margin: 0;
		padding-left: 18px;
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	.now {
		background: var(--surface-2);
		border-radius: var(--radius-sm);
		padding: 12px;
	}
	.now p {
		margin: 8px 0 0;
	}
	.row {
		display: flex;
		align-items: center;
		gap: 12px;
	}
	.muted {
		color: var(--ink-3);
		font-size: 0.85rem;
	}
	.staff {
		width: 128px;
		height: 60px;
		flex: none;
		background: #fff;
		border-radius: 8px;
	}
	.staff line {
		stroke: #555;
		stroke-width: 0.8;
	}
	.staff .clef {
		font-size: 46px;
		fill: #222;
	}
	.staff .acc {
		font-size: 19px;
		font-weight: 700;
		text-anchor: middle;
		dominant-baseline: central;
	}
	.grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
		gap: 10px;
	}
	.key {
		display: flex;
		flex-direction: column;
		gap: 4px;
		padding: 8px;
		border-radius: var(--radius-sm);
		border: 1px solid var(--line);
	}
	.key.current {
		border-color: var(--accent);
		box-shadow: inset 0 0 0 1px var(--accent);
	}
	.key .staff {
		width: 100%;
		height: auto;
	}
	.label {
		display: flex;
		flex-direction: column;
		font-size: 0.82rem;
		color: var(--ink-2);
		line-height: 1.3;
	}
	.label strong {
		color: var(--ink);
	}
	.letters {
		color: var(--ink-3);
	}
</style>
