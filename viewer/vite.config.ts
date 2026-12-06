import { defineConfig, type Plugin, type PreviewServer, type ViteDevServer } from 'vite';
import { copyFileSync, createReadStream, existsSync, mkdirSync } from 'node:fs';
import { resolve, sep } from 'node:path';

const here = import.meta.dirname;

// The viewer loads its decoders from ./draco/ and ./basis/ (docs/bridge.md), so copy them into public/.
// Only the WASM glTF Draco decoder: JCEF always has WebAssembly.
const libs = resolve(here, 'node_modules/three/examples/jsm/libs');
for (const [from, to] of [
  ['draco/gltf/draco_wasm_wrapper.js', 'draco/draco_wasm_wrapper.js'],
  ['draco/gltf/draco_decoder.wasm', 'draco/draco_decoder.wasm'],
  ['basis/basis_transcoder.js', 'basis/basis_transcoder.js'],
  ['basis/basis_transcoder.wasm', 'basis/basis_transcoder.wasm'],
]) {
  mkdirSync(resolve(here, 'public', to, '..'), { recursive: true });
  copyFileSync(resolve(libs, from), resolve(here, 'public', to));
}

// three's DRACOLoader/KTX2Loader point at their default decoders with new URL(..., import.meta.url),
// which makes Vite emit every decoder variant into assets/. We set explicit paths, so hide those URLs.
const noDefaultDecoders: Plugin = {
  name: 'no-default-decoders',
  enforce: 'pre',
  transform(code, id) {
    if (/(DRACO|KTX2)Loader\.js$/.test(id)) return code.replaceAll('import.meta.url', 'location.href');
  },
};

// Dev and `vite preview` only: /model/<name> serves fixtures/<name>, like the plugin's request handler.
function serveFixtures({ middlewares }: ViteDevServer | PreviewServer) {
  const root = resolve(here, 'fixtures');
  middlewares.use('/model', (req, res) => {
    const file = resolve(root, decodeURIComponent((req.url ?? '').split('?')[0].slice(1)));
    if (!file.startsWith(root + sep) || !existsSync(file)) {
      res.statusCode = 404;
      res.end('Not found');
      return;
    }
    createReadStream(file).pipe(res);
  });
}
const fixtures: Plugin = { name: 'fixtures', apply: 'serve', configureServer: serveFixtures, configurePreviewServer: serveFixtures };

export default defineConfig(({ command }) => ({
  // IDE: https://glbviewer.local/viewer/ (relative paths). Dev/preview: /viewer/ so ../model/ hits the fixtures route.
  base: command === 'serve' ? '/viewer/' : './',
  plugins: [noDefaultDecoders, fixtures],
  build: { chunkSizeWarningLimit: 1000 },
}));
