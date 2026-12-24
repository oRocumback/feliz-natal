import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// `npm run build`          -> build normal em dist/
// `SINGLEFILE=1 npm run build` -> tudo inline num unico index.html
export default defineConfig({
  base: './',
  plugins: process.env.SINGLEFILE ? [viteSingleFile()] : [],
  build: {
    target: 'es2022',
    assetsInlineLimit: 100_000,
  },
});
