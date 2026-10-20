import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // LAN access + session cookies that just work:
  //   1. host: true → the dev server listens on all interfaces, so coworkers
  //      open the app via this machine's LAN IP.
  //   2. proxy → the browser only ever talks to ONE origin (:5173). Requests
  //      to /api/* are forwarded server-side to Express(:5000), so the httpOnly
  //      session cookie is same-origin — no cross-port cookiePolicy quirks.
  server: {
    host: true,
    strictPort: true, // fail loudly if 5173 is taken instead of drifting to 5174 (breaks OAuth expectations)
    proxy: {
      '/api': {
        target: 'http://localhost:5000',
      },
    },
  },
  build: {
    cssMinify: 'esbuild',
  },
})
