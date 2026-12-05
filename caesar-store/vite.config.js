import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// Pisahkan library besar agar chunk awal tetap di bawah 500 kB
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: { host: '0.0.0.0', port: 5173, allowedHosts: true },
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'vendor-react', test: /node_modules.(react|react-dom|react-router|scheduler)./, priority: 30 },
            { name: 'vendor-motion', test: /node_modules.(framer-motion|motion-dom|motion-utils)./, priority: 20 },
            { name: 'vendor-supabase', test: /node_modules.(@supabase|isows)./, priority: 10 },
          ],
        },
      },
    },
  },
});
