<script lang="ts">
	import type { Snippet } from 'svelte';

	interface Props {
		title: string;
		onclose: () => void;
		children: Snippet;
	}

	let { title, onclose, children }: Props = $props();
</script>

<svelte:window onkeydown={(e) => e.key === 'Escape' && onclose()} />

<div class="backdrop" role="presentation" onclick={onclose}></div>
<div class="sheet" role="dialog" aria-modal="true" aria-label={title}>
	<div class="head">
		<h2>{title}</h2>
		<button class="done" onclick={onclose}>Done</button>
	</div>
	{@render children()}
</div>

<style>
	.backdrop {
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
		max-height: 88dvh;
		overflow: auto;
		background: var(--surface);
		border-radius: 18px 18px 0 0;
		padding: 16px 16px calc(var(--safe-bottom) + 20px);
		max-width: 640px;
		margin: 0 auto;
		box-shadow: 0 -4px 24px rgb(0 0 0 / 0.15);
	}
	.head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		margin-bottom: 12px;
		position: sticky;
		top: -16px;
		margin-top: -16px;
		padding-top: 16px;
		background: var(--surface);
		z-index: 1;
	}
	h2 {
		margin: 0;
	}
	.done {
		border: 0;
		background: var(--accent);
		color: var(--accent-ink);
		padding: 6px 14px;
		border-radius: 999px;
		font-weight: 600;
		min-height: 34px;
	}
</style>
