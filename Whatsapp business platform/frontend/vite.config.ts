import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import basicSsl from '@vitejs/plugin-basic-ssl';

export default defineConfig({
  plugins: [react(), basicSsl()],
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
      },
      '/socket.io': {
        target: 'http://localhost:7050',
        ws: true,
        changeOrigin: true
      }
    }
  }
});
