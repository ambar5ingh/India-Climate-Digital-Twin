import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Served from https://ambar5ingh.github.io/India-Climate-Digital-Twin/
export default defineConfig({
  base: process.env.VITE_BASE ?? '/India-Climate-Digital-Twin/',
  plugins: [react()],
  build: { chunkSizeWarningLimit: 2500 },
});
