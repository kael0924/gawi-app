import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'path';

export default defineConfig({
  plugins: [react()],
  define: { 'process.env.NODE_ENV': '"production"' },
  build: {
    outDir: process.env.MX_OUT || resolve(__dirname, '../gawi-proposal/lib'),
    emptyOutDir: true,
    cssCodeSplit: false,
    lib: { entry: resolve(__dirname, 'demos.tsx'), name: 'GawiMX', formats: ['iife'], fileName: () => 'mx.js', cssFileName: 'mx' },
  },
});
