import path from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

import { metadata, type Lang } from './utils/language.ts';

function localize(html: string, lang: Lang) {
  const { title, url, tags, home } = metadata(lang);
  const head = [
    `<title>${title}</title>`,
    `<link rel="canonical" href="${url}" />`,
    ...['en', 'es', 'x-default'].map(
      (code) => `<link rel="alternate" hreflang="${code}" href="${home}${code === 'es' ? 'es/' : ''}" />`,
    ),
    ...Object.entries(tags).map(
      ([key, content]) => `<meta ${key.startsWith('og:') ? 'property' : 'name'}="${key}" content="${content}" />`,
    ),
  ];
  return html.replace('<html lang="en">', `<html lang="${lang}">`).replace('<!-- metadata -->', head.join('\n    '));
}

export default defineConfig({
  server: {
    port: 20777,
    host: '127.0.0.1',
    strictPort: true,
  },
  preview: {
    port: 20778,
    strictPort: true,
  },
  plugins: [
    react(),
    tailwindcss(),
    {
      name: 'localized-pages',
      enforce: 'post',
      transformIndexHtml(html, ctx) {
        if (ctx.bundle) return html;
        return localize(html, ctx.originalUrl?.startsWith('/es/') ? 'es' : 'en');
      },
      generateBundle(_, bundle) {
        const page = bundle['index.html'];
        if (page?.type !== 'asset' || typeof page.source !== 'string') throw new Error('Missing editor page');
        this.emitFile({ type: 'asset', fileName: 'es/index.html', source: localize(page.source, 'es') });
        page.source = localize(page.source, 'en');
      },
    },
  ],
  build: {
    rolldownOptions: {
      output: {
        // Three.js changes less often than the app, so its own chunk stays cached across deploys.
        codeSplitting: { groups: [{ name: 'three', test: /[\\/]node_modules[\\/]three[\\/]/ }] },
      },
    },
  },
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, '.'),
    },
  },
});
