import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      manifest: {
        name: 'Hospital Triage & Accountability (synthetic data)',
        short_name: 'HTA',
        display: 'standalone',
        theme_color: '#1f2937',
        background_color: '#ffffff',
        icons: [],
      },
    }),
  ],
  server: {
    port: Number(process.env.WEB_PORT ?? 5173),
    strictPort: true,
    proxy: {
      '/api': {
        target: process.env.API_TARGET ?? 'http://localhost:4000',
        rewrite: (p) => p.replace(/^\/api/, ''),
      },
      '/socket.io': { target: process.env.API_TARGET ?? 'http://localhost:4000', ws: true },
    },
  },
});
