import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// In development the API runs on :4000 and is proxied, so the browser sees a
// single origin (cookies, CSRF and Google redirects behave exactly as in production).
const API = process.env.VITE_API_PROXY || 'http://localhost:4000';

export default defineConfig({
  plugins: [react()],
  base: '/',
  server: {
    port: 5173,
    strictPort: true,
    open: false,
    proxy: { '/api': { target: API, changeOrigin: false, xfwd: true } },
  },
  preview: { port: 5173, proxy: { '/api': { target: API, changeOrigin: false, xfwd: true } } },
  build: { chunkSizeWarningLimit: 2000 },
});
