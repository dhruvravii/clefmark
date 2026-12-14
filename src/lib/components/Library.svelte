<script lang="ts">
	import type { ScoreInfo } from '#lib/storage.ts';

	interface Props {
		scores: ScoreInfo[];
		currentId: string | null;
		onopen: (id: string) => void;
		onadd: () => void;
		onrename: (id: string, name: string) => void;
		ondelete: (id: string) => void;
	}

	let { scores, currentId, onopen, onadd, onrename, ondelete }: Props = $props();

	const kind = (s: ScoreInfo) => (s.type === 'application/pdf' || s.name.toLowerCase().endsWith('.pdf') ? 'PDF' : 'Image');
	const size = (bytes: number) => (bytes > 1e6 ? `${(bytes / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1e3))} KB`);
	const when = (t: number) => {
		const days = Math.floor((Date.now() - t) / 86_400_000);
		return days === 0 ? 'today' : days === 1 ? 'yesterday' : days < 30 ? `${days} days ago` : new Date(t).toLocaleDateString();
	};

	function rename(s: ScoreInfo) {
		const name = prompt('Rename score', s.name)?.trim();
		if (name && name !== s.name) onrename(s.id, name);
	}

	function remove(s: ScoreInfo) {
		if (confirm(`Remove “${s.name}” from this device?`)) ondelete(s.id);
	}
</script>

<div class="library">
	<button class="add" onclick={onadd}>
		<span class="plus">+</span>
		<span>Add sheet music<small>Photo, screenshot or PDF</small></span>
	</button>

	{#if scores.length}
		<ul>
			{#each scores as s (s.id)}
				<li class:current={s.id === currentId}>
					<button class="open" onclick={() => onopen(s.id)}>
						<span class="badge">{kind(s)}</span>
						<span class="text">
							<span class="name">{s.name}</span>
							<small>
								{s.id === currentId ? 'Open now' : `Opened ${when(s.opened)}`}{s.page > 0 ? ` · page ${s.page + 1}` : ''} · {size(s.size)}
							</small>
						</span>
					</button>
					<button class="icon-btn" onclick={() => rename(s)} aria-label="Rename {s.name}">✎</button>
					<button class="icon-btn" onclick={() => remove(s)} aria-label="Remove {s.name}">✕</button>
				</li>
			{/each}
		</ul>
		<p class="hint">Scores are saved on this device only. Add Clefmark to your Home Screen so iOS keeps them.</p>
	{:else}
		<p class="hint">Scores you open are saved here, so you can come back to them without uploading again.</p>
	{/if}
</div>

<style>
	.library {
		display: flex;
		flex-direction: column;
		gap: 10px;
	}
	.add {
		display: flex;
		align-items: center;
		gap: 12px;
		padding: 12px;
		border: 1.5px dashed var(--accent);
		border-radius: var(--radius-sm);
		background: none;
		color: var(--accent);
		font-weight: 600;
		text-align: left;
	}
	.add small {
		display: block;
		font-weight: 400;
		color: var(--ink-3);
		font-size: 0.82rem;
	}
	.plus {
		font-size: 1.6rem;
		line-height: 1;
		width: 28px;
		text-align: center;
	}
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	li {
		display: flex;
		align-items: center;
		gap: 4px;
		border-radius: var(--radius-sm);
		background: var(--surface-2);
	}
	li.current {
		box-shadow: inset 0 0 0 1.5px var(--accent);
	}
	.open {
		flex: 1;
		min-width: 0;
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 10px 12px;
		border: 0;
		background: none;
		text-align: left;
	}
	.badge {
		flex: none;
		font-size: 0.7rem;
		font-weight: 700;
		letter-spacing: 0.04em;
		text-transform: uppercase;
		padding: 3px 6px;
		border-radius: 6px;
		background: var(--surface);
		color: var(--ink-2);
	}
	.text {
		min-width: 0;
		display: flex;
		flex-direction: column;
	}
	.name {
		font-weight: 600;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	small {
		color: var(--ink-3);
		font-size: 0.8rem;
	}
	.icon-btn {
		flex: none;
		width: 38px;
		height: 38px;
		border: 0;
		background: none;
		color: var(--ink-3);
		font-size: 1rem;
		border-radius: 50%;
	}
	.hint {
		font-size: 0.82rem;
		color: var(--ink-3);
		margin: 4px 0 0;
	}
</style>
