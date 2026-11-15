import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 3000,
    host: true,
    proxy: {
      '/api': {
        target: 'http://localhost:7050',
        changeOrigin: true
      },
      '/business': {
        target: 'http://localhost:7050',
        changeOrigin: true
      },
      '/whatsappbusiness': {
        target: 'http://localhost:7050',
        changeOrigin: true
      },
      '/MessageRider': {
        target: 'http://localhost:7050',
        changeOrigin: true
      }
    }
  }
});
