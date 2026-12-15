import adapter from '@sveltejs/adapter-cloudflare';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite';

export default defineConfig({
	server: {
		// Cloud dev environments serve the dev server on a forwarded subdomain.
		allowedHosts: ['.coder.unixfy.net'],
		// In dev the backend is reached through this server, so only port 5173 needs forwarding.
		proxy: { '/geo': 'http://localhost:8080', '/ws': { target: 'ws://localhost:8080', ws: true } }
	},
	plugins: [
		sveltekit({
			compilerOptions: {
				// Force runes mode for the project, except for libraries. Can be removed in svelte 6.
				runes: ({ filename }) =>
					filename.split(/[/\\]/).includes('node_modules') ? undefined : true
			},

			adapter: adapter()
		})
	]
});
