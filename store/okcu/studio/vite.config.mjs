import { fileURLToPath } from 'node:url';
const at = (p) => fileURLToPath(new URL(p, import.meta.url));
const okcu = at('../../../games/okcu/src');
export default {
  root: at('.'),
  configFile: false,
  base: './',
  publicDir: at('../../../apps/okcu-3d/public'),
  logLevel: 'warn',
  resolve: {
    alias: [
      { find: /^@sim\//, replacement: `${okcu}/sim/` },
      { find: /^@okcu\//, replacement: `${okcu}/` },
      { find: /^three$/, replacement: at('../../../node_modules/three') },
      { find: /^three\/addons\//, replacement: `${at('../../../node_modules/three/examples/jsm')}/` },
    ],
  },
  build: { target: 'es2022', assetsInlineLimit: 0 },
  server: { port: 5191, strictPort: true, fs: { allow: [at('../../..')] } },
};
