import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import path from 'path';

// Endereço escrito nos HTMLs (canonical e prévia de links). Na Netlify, troca pelo
// endereço real do site, que ela informa na variável URL.
const DEFAULT_SITE_URL = 'https://mar-ia-mhjz.vercel.app';
const siteUrl = (process.env.NETLIFY && process.env.URL) || DEFAULT_SITE_URL;

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    {
      name: 'endereco-do-site',
      transformIndexHtml: (html) =>
        html.replaceAll(DEFAULT_SITE_URL, siteUrl.replace(/\/+$/, '')),
    },
  ],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  build: {
    chunkSizeWarningLimit: 3000,
    rollupOptions: {
      input: {
        chat: path.resolve(__dirname, 'chat.html'),
        main: path.resolve(__dirname, 'index.html'),
      },
    },
  },
});
