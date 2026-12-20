import { defineConfig } from 'vite';
import { HttpsProxyAgent } from 'https-proxy-agent';

// Hosts whose data the dev server proxies, because their CORS policy does not allow
// localhost. The deployed site fetches them directly (see src/data/catalogue.js).
export const LIVE_HOSTS = ['osgeodev.bgs.ac.uk'];

// Behind a corporate/outbound proxy, honour HTTPS_PROXY for the dev-server proxy too.
const outbound = process.env.HTTPS_PROXY || process.env.https_proxy;
const agent = outbound ? new HttpsProxyAgent(outbound) : undefined;

const proxy = Object.fromEntries(
  LIVE_HOSTS.map((host) => [
    `/__live/${host}`,
    {
      target: `https://${host}`,
      changeOrigin: true,
      agent,
      rewrite: (p) => p.slice(`/__live/${host}`.length),
    },
  ]),
);

export default defineConfig({
  // Relative base so the build works at https://<user>.github.io/<repo>/ and anywhere else.
  base: './',
  server: { proxy },
  preview: { proxy },
  worker: { format: 'es' },
  build: { chunkSizeWarningLimit: 1500 },
});
