import { defineConfig } from 'vite';

export default defineConfig({
  root: 'web',
  build: {
    outDir: '../dist/web',
    emptyOutDir: true,
    chunkSizeWarningLimit: 1200,
    rolldownOptions: {
      output: {
        // The games add-on (web/src/games) loads on demand: its files are easy to tell apart.
        chunkFileNames: (chunk) =>
          chunk.facadeModuleId?.includes('/web/src/games/')
            ? 'assets/games-[hash].js'
            : 'assets/[name]-[hash].js',
      },
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/ws': { target: 'ws://127.0.0.1:4777', ws: true },
      '/api': { target: 'http://127.0.0.1:4777' },
    },
  },
});
