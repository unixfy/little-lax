import { defineEnvVars } from '@sveltejs/kit/env';

export const variables = defineEnvVars({
	PUBLIC_BACKEND_URL: {
		public: true,
		static: true,
		description: 'Base URL of the Little LAX backend, e.g. https://api.example.com (WebSocket is derived from it)'
	}
});
