<script lang="ts">
	import favicon from '#lib/assets/favicon.svg';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
	<link rel="preload" href="/fonts/archivo-latin.woff2" as="font" type="font/woff2" crossorigin="anonymous" />
	<meta name="theme-color" content="#1f2a44" />
	<meta name="description" content="A live model of LAX: every plane, train and freeway lane around the airport, moving in real time." />
</svelte:head>

{@render children()}

<style>
	@font-face {
		font-family: 'Archivo';
		font-style: normal;
		font-weight: 100 900;
		font-display: swap;
		src: url('/fonts/archivo-latin.woff2') format('woff2');
	}
	:global(:root) {
		--ground: #dfe5e8;
		--navy: #1f2a44;
		--white: #fbfaf6;
		--yellow: #f2b705;
		--red: #d6402b;
		--navy-soft: #4a5672;
		font-family: 'Archivo', system-ui, sans-serif;
		color: var(--navy);
		background: var(--ground);
		font-variant-numeric: tabular-nums;
	}
	:global(body) {
		margin: 0;
	}
	:global(::selection) {
		background: var(--yellow);
		color: var(--navy);
	}
	:global(:focus-visible) {
		outline: 2px solid var(--red);
		outline-offset: 2px;
	}
</style>
