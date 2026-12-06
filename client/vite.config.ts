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
      if (pathname && ['/admin', '/admin/login', '/agentic'].includes(pathname)) {
        const search = request.url?.includes('?') ? request.url.slice(request.url.indexOf('?')) : '';
        request.url = `/admin.html${search}`;
      }
      next();
    });
  },
};

export default defineConfig({
  plugins: [previewAdminRoutes, react(), tailwindcss()],
  build: {
    assetsDir: 'static',
    manifest: true,
    rollupOptions: {
      input: {
        landing: resolve(configDir, 'index.html'),
        admin: resolve(configDir, 'admin.html'),
      },
    },
  },
  server: {
    host: '127.0.0.1',
    strictPort: true,
    port: 5173,
  },
});
