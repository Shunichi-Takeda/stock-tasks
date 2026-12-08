import { defineConfig } from 'vite';

// content script は ES モジュールを読めないので、1ファイルの IIFE にまとめる。
// manifest.json とアイコンは public/ から dist/ にそのまま写る。
export default defineConfig({
  esbuild: { jsx: 'automatic', jsxImportSource: 'preact' },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    target: 'chrome120',
    minify: false,
    lib: {
      entry: 'src/content.tsx',
      formats: ['iife'],
      name: 'StockTasks',
      fileName: () => 'content.js',
    },
  },
  define: { 'process.env.NODE_ENV': '"production"' },
});
