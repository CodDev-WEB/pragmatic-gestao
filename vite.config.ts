import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';

const vendor = (id: string, pkgs: string[]) => pkgs.some((p) => id.includes(`/node_modules/${p}/`));

export default defineConfig({
  plugins: [react()],
  resolve: { alias: { '@': path.resolve(__dirname, 'src') } },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id: string) {
          if (vendor(id, ['recharts', 'd3-shape', 'd3-scale', 'victory-vendor'])) return 'charts';
          if (vendor(id, ['@supabase'])) return 'supabase';
          if (vendor(id, ['react', 'react-dom', 'react-router', 'react-router-dom', '@tanstack', 'scheduler'])) return 'react';
          return undefined;
        },
      },
    },
  },
});
