import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react-swc';
import tailwindcss from '@tailwindcss/vite';

// The build goes straight into the Python package, which serves it.
// `npm run dev` proxies the API to a couchd running in demo mode:
//   COUCH_DEMO=1 python3 -m couchd serve
export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: { outDir: '../couchd/web', emptyOutDir: true, target: 'es2022' },
  server: {
    proxy: {
      '/api': 'http://127.0.0.1:7788',
      '/ws': { target: 'ws://127.0.0.1:7788', ws: true },
    },
  },
});
