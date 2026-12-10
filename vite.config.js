import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss()],
  build: {
    outDir: 'dist',
    sourcemap: false,
    target: ['es2020', 'chrome90', 'safari14'],
    rollupOptions: {
      output: {
        manualChunks: {
          'vendor-react': ['react', 'react-dom'],
          'vendor-icons': ['lucide-react'],
          'vendor-virtual': ['@tanstack/react-virtual'],
        },
      },
    },
  },
  server: {
    host: '0.0.0.0',
    port: 5175,
  },
  test: {
    globals: false,
    environment: 'jsdom',
  },
});
