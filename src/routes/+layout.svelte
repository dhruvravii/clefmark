<script lang="ts">
	import '../app.css';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();
</script>

<svelte:head>
	<title>Clefmark: learn to read sheet music</title>
	<meta name="description" content="Open a photo or PDF of sheet music and switch between the plain notes and labelled note names." />
</svelte:head>

{@render children()}
