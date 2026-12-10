import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:3000',
        changeOrigin: true,
        timeout: 65000,
        proxyTimeout: 65000
      }
    }
  },
  build: {
    outDir: 'dist',
    sourcemap: false
  }
});
