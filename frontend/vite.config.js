/* eslint-disable no-undef */
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  // Where does /api/* get forwarded? Everything below assumes ONE origin
  // (:5173) serves the app AND the API to the browser, so the httpOnly
  // session cookie is always same-origin. The only thing that may vary per
  // machine is where the Express backend actually lives:
  //   - same machine as this frontend (the default, everyone running solo):
  //       no config needed → http://localhost:5000
  //   - this frontend on a coworker's computer, backend on another machine:
  //       set VITE_API_PROXY_TARGET=http://<backend-host-LAN-IP>:5000 in
  //       frontend/.env — hardcoding localhost here would send the proxy to
  //       the coworker's own machine (localhost is THEIR computer, not ours).
  const env = loadEnv(mode, process.cwd());
  const apiProxyTarget =
    process.env.VITE_API_PROXY_TARGET ||
    env.VITE_API_PROXY_TARGET ||
    process.env.VITE_BACKEND_URL ||
    env.VITE_BACKEND_URL ||
    'http://localhost:5000';

  // Always print where /api is forwarded to. A wrong target is the number one
  // reason a coworker's login fails: "localhost" on THEIR machine is their
  // own computer, not the server, and the proxy answers ECONNREFUSED.
  const pointsAtThisMachine = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(apiProxyTarget);
  console.log(
    `[vite] /api proxy target: ${apiProxyTarget}` +
      (pointsAtThisMachine ? '  (this machine - only right if the backend runs here)' : ''),
  );
  return {
    plugins: [react()],
    // LAN access + session cookies that just work:
    //   1. host: true → the dev server listens on all interfaces, so coworkers
    //      open the app via this machine's LAN IP.
    //   2. proxy → the browser only ever talks to ONE origin (:5173). Requests
    //      to /api/* are forwarded server-side to Express, so the httpOnly
    //      session cookie is same-origin — no cross-port cookiePolicy quirks.
    server: {
      host: true,
      allowedHosts: true,
      strictPort: true, // fail loudly if 5173 is taken instead of drifting to 5174 (the LAN URLs people bookmark would break)
      fs: {
        // Never expose env files or other secrets through the dev server,
        // even on the LAN (host: true). Vite denies these by default, but
        // pinning the list keeps the guarantee explicit.
        deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**'],
      },
      proxy: {
        '/api': {
          target: apiProxyTarget,
          changeOrigin: true,
        },
        // One authenticated WebSocket endpoint, same origin as /api so the
        // httpOnly session cookie is sent on the upgrade handshake.
        '/ws': {
          target: apiProxyTarget,
          changeOrigin: true,
          ws: true,
        },
      },
    },
    build: {
      cssMinify: 'esbuild',
      // Never ship source maps to production: they expose the original source.
      sourcemap: false,
    },
  };
})


