import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const configDir = dirname(fileURLToPath(import.meta.url));
const previewAdminRoutes = {
	name: 'myforever-preview-admin-routes',
	configureServer(server: import('vite').ViteDevServer) {
		server.middlewares.use((request, _response, next) => {
			const pathname = request.url?.split('?', 1)[0];
			if (
				(pathname && ['/home', '/admin', '/admin/login', '/agentic', '/host', '/host/new', '/host/existing', '/dev'].includes(pathname)) ||
				pathname?.startsWith('/deployed/')
			) {
				const search = request.url?.includes('?') ? request.url.slice(request.url.indexOf('?')) : '';
				request.url = `/admin.html${search}`;
			}
			next();
		});
	},
};
const apiTarget = process.env.MYFOREVER_API_TARGET || 'http://127.0.0.1:8000';
export default defineConfig({
	plugins: [previewAdminRoutes, react(), tailwindcss()],
	build: {
		assetsDir: 'static',
		manifest: true,
		rollupOptions: { input: { landing: resolve(configDir, 'index.html'), admin: resolve(configDir, 'admin.html') } },
	},
	server: {
		host: '127.0.0.1',
		strictPort: true,
		port: 5173,
		proxy: {
			'/api': { target: apiTarget, changeOrigin: false },
			'/ws': { target: apiTarget, ws: true, changeOrigin: false },
			'/preview': { target: apiTarget, changeOrigin: false },
			'/download': { target: apiTarget, changeOrigin: false },
			'/zip': { target: apiTarget, changeOrigin: false },
			'/assets': { target: apiTarget, changeOrigin: false },
			'/hosted': { target: apiTarget, changeOrigin: false },
		},
	},
});
