import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vitest/config';

export default defineConfig({
	plugins: [
		sveltekit({
			compilerOptions: {
				runes: ({ filename }) =>
					filename.split(/[/\\]/).includes('node_modules') ? undefined : true
			},
			adapter: adapter(),
			// Hash routing lets the static build run on any host (GitHub Pages, Netlify, a phone's
			// "Add to Home Screen") without server-side rewrites.
			router: { type: 'hash' },
			// GitHub Pages serves the site from /<repo>; CI sets BASE_PATH.
			paths: { base: (process.env.BASE_PATH ?? '') as '' | `/${string}` }
		})
	],
	test: {
		// src/dev holds debugging tools, run on demand with `npm run overlay`.
		include: process.env.DEV_TOOLS ? ['src/dev/**/*.test.ts'] : ['src/lib/**/*.test.ts']
	}
});
