// The vite config of a Phaser game's poster studio (store/<slug>/studio).
import { fileURLToPath } from 'node:url';
const repo = fileURLToPath(new URL('../../..', import.meta.url));
export const studioConfig = (slug) => ({
  root: `${repo}store/${slug}/studio`,
  configFile: false,
  logLevel: 'warn',
  cacheDir: `${repo}node_modules/.vite-studio-${slug}`,
  server: { port: 5190, strictPort: false, fs: { allow: [repo] } },
});
