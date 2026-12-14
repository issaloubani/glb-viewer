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

// ORT's bundle points at its 28 MB .wasm with new URL(..., import.meta.url), which makes Vite emit it.
// The plugin serves it from /ai/ (docs/image-to-3d.md) and we set ort.env.wasm.wasmPaths, so hide that URL.
const noOrtWasm: Plugin = {
  name: 'no-ort-wasm',
  enforce: 'pre',
  transform(code, id) {
    if (id.includes('onnxruntime-web')) return code.replaceAll('.wasm",import.meta.url', '.wasm",location.href');
  },
};

// Dev and `vite preview` only, like the plugin's request handler: /model/<name> serves fixtures/<name>,
// /ai/<name> serves $GLB_AI_DIR/<name> (the AI files for Image to 3D).
function serveDir({ middlewares }: ViteDevServer | PreviewServer, route: string, root: string) {
  middlewares.use(route, (req, res) => {
    const file = resolve(root, decodeURIComponent((req.url ?? '').split('?')[0].slice(1)));
    if (!file.startsWith(root + sep) || !existsSync(file)) {
      res.statusCode = 404;
      res.end('Not found');
      return;
    }
    if (file.endsWith('.wasm')) res.setHeader('Content-Type', 'application/wasm');
    createReadStream(file).pipe(res);
  });
}
function serveLocal(server: ViteDevServer | PreviewServer) {
  serveDir(server, '/model', resolve(here, 'fixtures'));
  if (process.env.GLB_AI_DIR) serveDir(server, '/ai', resolve(process.env.GLB_AI_DIR));
}
const fixtures: Plugin = { name: 'fixtures', apply: 'serve', configureServer: serveLocal, configurePreviewServer: serveLocal };

// Cross-origin isolation, so ORT can use WASM threads. The plugin sends the same headers.
const isolation = { 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp' };

export default defineConfig(({ command }) => ({
  // IDE: https://glbviewer.local/viewer/ (relative paths). Dev/preview: /viewer/ so ../model/ hits the fixtures route.
  base: command === 'serve' ? '/viewer/' : './',
  plugins: [noDefaultDecoders, noOrtWasm, fixtures],
  worker: { format: 'es', plugins: () => [noOrtWasm] },
  // Unbundled in dev, so ORT's threads can re-import its own file through import.meta.url.
  optimizeDeps: { exclude: ['onnxruntime-web'] },
  server: { headers: isolation },
  preview: { headers: isolation },
  build: {
    chunkSizeWarningLimit: 1000,
    rolldownOptions: { input: [resolve(here, 'index.html'), resolve(here, 'generate.html')] },
  },
}));
