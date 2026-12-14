// Image to 3D pipeline (docs/image-to-3d.md), off the main thread. The page terminates this worker to cancel.
import * as THREE from 'three';
import { MarchingCubes } from 'three/addons/objects/MarchingCubes.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import type { InferenceSession } from 'onnxruntime-web/webgpu';
import { activeCells, alphaBBox, atlasLayout, cellCorners, cellWeights, CH, isSecond, features, fitRect, gridPoints, hasTransparency, INPUT, isnetInput, normalize, refine, relayout, THRESHOLD, toNCHW } from './helpers';

export type RunRequest = { imageUrl: string; removeBackground: boolean; resolution: number; bakeTexture: boolean };
export type WorkerMessage =
  | { type: 'progress'; text: string }
  | { type: 'ep'; ep: 'webgpu' | 'wasm'; reason?: string }
  | { type: 'input'; image: ImageBitmap }
  | { type: 'done'; glb: ArrayBuffer; triangles: number; timings: [string, number][] }
  | { type: 'error'; message: string };

const AI = new URL('/ai/', location.href).href; // the plugin serves the cache dir here; never bundled
const COARSE = 64, CHUNK = 131072, ISNET = 1024;

const post = (m: WorkerMessage, transfer: Transferable[] = []) => (self as unknown as Worker).postMessage(m, transfer);
const progress = (text: string) => post({ type: 'progress', text });

let ort: typeof import('onnxruntime-web/webgpu');
let ep: 'webgpu' | 'wasm' = 'wasm';
let encoder: InferenceSession | undefined, decoder: InferenceSession, isnet: InferenceSession | undefined;

const session = (file: string, options: InferenceSession.SessionOptions = {}) =>
  ort.InferenceSession.create(AI + file, { executionProviders: [ep], ...options });
const external = () => ({ externalData: [{ path: 'triplane_q8.onnx.data', data: AI + 'triplane_q8.onnx.data' }] });
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

type Adapter = { info?: unknown; requestAdapterInfo?: () => Promise<unknown> };
type Gpu = { requestAdapter(options?: unknown): Promise<Adapter | null> };

/** JCEF in IDEs up to 2025.x is Chromium < 127, which has no GPUAdapter.info; ORT 1.31 reads it while creating a session. */
function polyfillAdapterInfo() {
  const gpu = (navigator as unknown as { gpu?: Gpu }).gpu;
  if (!gpu) return;
  const request = gpu.requestAdapter.bind(gpu);
  gpu.requestAdapter = async (options) => {
    const adapter = await request(options);
    if (adapter && !('info' in adapter)) Object.defineProperty(adapter, 'info', { value: (await adapter.requestAdapterInfo?.()) ?? {} });
    return adapter;
  };
}

/** Some WebGPU implementations load the models but fail to run them (Chromium 122: a kernel pipeline never compiles). */
async function fallbackToCpu(reason: string) {
  await Promise.all([encoder?.release(), decoder?.release(), isnet?.release()]);
  encoder = isnet = undefined;
  ep = 'wasm';
  post({ type: 'ep', ep, reason });
  progress('Loading AI models (CPU)…');
  encoder = await session('triplane_q8.onnx', external());
  decoder = await session('decoder.onnx');
}

/** Runs a GPU step; if WebGPU fails there, switches to CPU and runs it again. */
async function withFallback<T>(step: () => Promise<T>): Promise<T> {
  try {
    return await step();
  } catch (e) {
    if (ep !== 'webgpu') throw e;
    await fallbackToCpu('WebGPU failed: ' + message(e));
    return step();
  }
}

async function loadModels() {
  polyfillAdapterInfo();
  ort = await import('onnxruntime-web/webgpu');
  ort.env.wasm.wasmPaths = { wasm: AI + 'ort-wasm-simd-threaded.asyncify.wasm' };
  // shortcut: ORT's WASM threads never finish starting inside a Web Worker (session creation hangs, Chrome, ORT 1.31.1),
  // so the CPU path runs single-threaded. WebGPU is unaffected. Revisit if the CPU path is too slow.
  ort.env.wasm.numThreads = 1;
  if (!('gpu' in navigator)) {
    ep = 'wasm';
    post({ type: 'ep', ep, reason: 'WebGPU is not available' });
  } else {
    ep = 'webgpu';
    try {
      encoder = await session('triplane_q8.onnx', external());
      decoder = await session('decoder.onnx');
      post({ type: 'ep', ep });
      return;
    } catch (e) {
      ep = 'wasm';
      post({ type: 'ep', ep, reason: 'WebGPU failed: ' + message(e) });
    }
  }
  encoder = await session('triplane_q8.onnx', external());
  decoder = await session('decoder.onnx');
}

function pixels(src: CanvasImageSource & { width: number; height: number }) {
  const canvas = new OffscreenCanvas(src.width, src.height), g = canvas.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(src, 0, 0);
  return { canvas, g, data: g.getImageData(0, 0, src.width, src.height) };
}

/** IS-Net mask -> alpha of the original image. */
async function removeBackground(src: ImageBitmap): Promise<OffscreenCanvas> {
  isnet ??= await session('isnet-general-use.onnx');
  const small = new OffscreenCanvas(ISNET, ISNET), sg = small.getContext('2d', { willReadFrequently: true })!;
  sg.drawImage(src, 0, 0, ISNET, ISNET);
  const input = isnetInput(sg.getImageData(0, 0, ISNET, ISNET).data, ISNET);
  const out = await isnet.run({ [isnet.inputNames[0]]: new ort.Tensor('float32', input, [1, 3, ISNET, ISNET]) });
  const mask = normalize(new Float32Array((await out[isnet.outputNames[0]].getData()) as Float32Array));
  const img = sg.createImageData(ISNET, ISNET);
  for (let i = 0; i < mask.length; i++) {
    img.data.fill(mask[i] * 255, i * 4, i * 4 + 3);
    img.data[i * 4 + 3] = 255;
  }
  sg.putImageData(img, 0, 0);
  const { canvas, g, data } = pixels(src);
  g.drawImage(small, 0, 0, src.width, src.height); // bilinear resize of the mask
  const alpha = g.getImageData(0, 0, src.width, src.height).data;
  for (let i = 0; i < alpha.length; i += 4) data.data[i + 3] = alpha[i];
  g.putImageData(data, 0, 0);
  return canvas;
}

/** Crop to the subject, subject = 85% of a 512² frame, grey 0.5 background. */
async function preprocess(src: ImageBitmap | OffscreenCanvas) {
  const box = alphaBBox(pixels(src).data.data, src.width, src.height);
  if (!box) throw new Error('No foreground found in the image. Turn on "Remove background" or use another image.');
  const frame = new OffscreenCanvas(INPUT, INPUT), g = frame.getContext('2d', { willReadFrequently: true })!;
  g.fillStyle = 'rgb(128,128,128)';
  g.fillRect(0, 0, INPUT, INPUT);
  g.drawImage(src, box.x, box.y, box.w, box.h, ...fitRect(box.w, box.h));
  return { tensor: toNCHW(g.getImageData(0, 0, INPUT, INPUT).data, INPUT), preview: await createImageBitmap(frame) };
}

const feats = new Float32Array(CHUNK * 3 * CH);
async function decode(T: Float32Array, pts: Float32Array, n: number, output: 'density' | 'color') {
  features(T, pts, n, feats);
  const name = decoder.outputNames.find((o) => o.includes(output === 'density' ? 'dens' : 'col'))!;
  const res = await decoder.run({ [decoder.inputNames[0]]: new ort.Tensor('float32', feats.subarray(0, n * 3 * CH), [n, 3 * CH]) }, [name]);
  return (await res[name].getData()) as Float32Array;
}

/** Densities of grid points `indices` (index = x + y·S + z·S²) into field. */
async function evaluate(T: Float32Array, S: number, indices: Uint32Array, field: Float32Array, label: string) {
  const pts = new Float32Array(CHUNK * 3);
  for (let start = 0; start < indices.length; start += CHUNK) {
    const n = Math.min(CHUNK, indices.length - start);
    gridPoints(indices, start, n, S, pts);
    const density = await decode(T, pts, n, 'density');
    for (let k = 0; k < n; k++) field[indices[start + k]] = density[k];
    progress(`${label}: ${Math.round((100 * (start + n)) / indices.length)}%`);
  }
}

/** Vertex colours: one colour per vertex, interpolated across each triangle. Small file, soft colours. */
async function vertexColors(T: Float32Array, geo: THREE.BufferGeometry) {
  const positions = geo.attributes.position.array as Float32Array, count = geo.attributes.position.count;
  const colors = new Float32Array(count * 3), c = new THREE.Color();
  for (let start = 0; start < count; start += CHUNK) {
    const n = Math.min(CHUNK, count - start);
    const color = await decode(T, positions.subarray(start * 3, (start + n) * 3), n, 'color');
    for (let k = 0; k < n; k++) {
      c.setRGB(color[k * 3], color[k * 3 + 1], color[k * 3 + 2], THREE.SRGBColorSpace); // stored linear (glTF COLOR_0)
      colors.set([c.r, c.g, c.b], (start + k) * 3);
    }
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
}

/**
 * Texture bake: every texel of a per-triangle atlas gets the model's colour at its 3D point, so each triangle carries
 * dozens of colour samples instead of three. Returns a non-indexed geometry (each triangle needs its own UVs).
 */
async function bakeTexture(T: Float32Array, indexed: THREE.BufferGeometry) {
  const index = indexed.index!.array, pos = indexed.attributes.position.array as Float32Array, tris = index.length / 3;
  const atlas = atlasLayout(tris), { size, n, cell } = atlas;
  const rgba = new Uint8Array(size * size * 4).fill(128);
  for (let i = 3; i < rgba.length; i += 4) rgba[i] = 255;
  const pts = new Float32Array(CHUNK * 3), texel = new Uint32Array(CHUNK);
  let k = 0, done = 0;
  const flush = async () => {
    const color = await decode(T, pts, k, 'color'); // sRGB 0..1, written as-is into an sRGB texture
    for (let i = 0; i < k; i++) for (let j = 0; j < 3; j++) rgba[texel[i] * 4 + j] = Math.round(color[i * 3 + j] * 255);
    done += k;
    k = 0;
    progress(`Baking texture ${size}²: ${Math.round((100 * done) / (tris * cell * cell * 0.5))}%`);
  };
  for (let t = 0; t < tris; t++) {
    const second = (t & 1) === 1, c = t >> 1, x0 = (c % n) * cell, y0 = Math.floor(c / n) * cell;
    const a = index[t * 3] * 3, b = index[t * 3 + 1] * 3, d = index[t * 3 + 2] * 3;
    for (let y = 0; y < cell; y++)
      for (let x = 0; x < cell; x++) {
        if (isSecond(x, y, cell) !== second) continue;
        const [w0, w1, w2] = cellWeights(x + 0.5, y + 0.5, second, atlas);
        for (let j = 0; j < 3; j++) pts[k * 3 + j] = w0 * pos[a + j] + w1 * pos[b + j] + w2 * pos[d + j];
        texel[k++] = (y0 + y) * size + x0 + x;
        if (k === CHUNK) await flush();
      }
  }
  if (k) await flush();

  const geo = indexed.toNonIndexed();
  const uv = new Float32Array(tris * 6);
  for (let t = 0; t < tris; t++) {
    const c = t >> 1, x0 = (c % n) * cell, y0 = Math.floor(c / n) * cell, corners = cellCorners((t & 1) === 1, atlas);
    for (let i = 0; i < 3; i++) (uv[t * 6 + i * 2] = (x0 + corners[i * 2]) / size), (uv[t * 6 + i * 2 + 1] = (y0 + corners[i * 2 + 1]) / size);
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  const map = new THREE.DataTexture(rgba, size, size); // flipY false: uv v=0 is the first row, as glTF expects
  map.colorSpace = THREE.SRGBColorSpace;
  // No mipmaps: a smaller mip level averages unrelated neighbouring patches (dark speckles from a distance).
  map.magFilter = map.minFilter = THREE.LinearFilter;
  map.generateMipmaps = false;
  map.needsUpdate = true;
  return { geo, material: new THREE.MeshBasicMaterial({ map, side: THREE.DoubleSide }), size };
}

async function run({ imageUrl, removeBackground: rmbg, resolution: S, bakeTexture: bake }: RunRequest) {
  const timings: [string, number][] = [];
  let t = performance.now();
  const lap = (name: string) => {
    timings.push([name, performance.now() - t]);
    t = performance.now();
  };

  if (!encoder) {
    progress('Loading AI models…');
    await loadModels();
    lap('Load models');
  }

  progress('Reading image…');
  const response = await fetch(imageUrl);
  if (!response.ok) throw new Error(`Couldn't read the image (HTTP ${response.status}).`);
  const image = await createImageBitmap(await response.blob());
  let src: ImageBitmap | OffscreenCanvas = image;
  if (rmbg && !hasTransparency(pixels(image).data.data)) {
    progress('Removing background…');
    src = await withFallback(() => removeBackground(image));
    lap('Background removal');
  }
  const { tensor, preview } = await preprocess(src);
  post({ type: 'input', image: preview }, [preview]);

  progress('Encoding image…');
  const T = await withFallback(async () => {
    const out = await encoder!.run({ [encoder!.inputNames[0]]: new ort.Tensor('float32', tensor, [1, 3, INPUT, INPUT]) });
    return relayout((await out[encoder!.outputNames[0]].getData()) as Float32Array);
  });
  lap('Encoder');

  // Coarse-to-fine: a 64³ grid finds the surface, then only cells near it are evaluated at S³.
  const coarse = new Float32Array(COARSE ** 3);
  await withFallback(() => evaluate(T, COARSE, Uint32Array.from({ length: coarse.length }, (_, i) => i), coarse, `Density ${COARSE}³`));
  const mc = new MarchingCubes(S, new THREE.MeshBasicMaterial(), false, false, 1_500_000);
  mc.isolation = THRESHOLD;
  const todo = refine(coarse, COARSE, activeCells(coarse, COARSE), S, mc.field);
  await evaluate(T, S, todo, mc.field, `Density ${S}³ (${Math.round((100 * todo.length) / S ** 3)}% of points)`);
  lap('Density grid');

  progress('Building mesh…');
  mc.update();
  if (!mc.count) throw new Error('Empty mesh: nothing above the density threshold. Try another photo.');
  let geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(mc.geometry.attributes.position.array.slice(0, mc.count * 3), 3));
  mc.geometry.dispose();
  geo = mergeVertices(geo);
  lap('Marching cubes');

  geo.computeVertexNormals(); // on the indexed mesh, so a baked (non-indexed) copy keeps smooth normals
  const triangles = geo.index ? geo.index.count / 3 : geo.attributes.position.count / 3;
  let material: THREE.Material;
  if (bake) {
    const baked = await bakeTexture(T, geo);
    geo = baked.geo;
    material = baked.material;
    lap(`Texture bake ${baked.size}²`);
  } else {
    progress('Colouring vertices…');
    material = await vertexColors(T, geo);
    lap('Vertex colours');
  }

  const mesh = new THREE.Mesh(geo, material);
  mesh.rotation.x = -Math.PI / 2; // TripoSR is z-up; glTF is y-up
  const glb = (await new GLTFExporter().parseAsync(mesh, { binary: true })) as ArrayBuffer;
  post({ type: 'done', glb, triangles, timings }, [glb]);
}

self.onmessage = (e: MessageEvent<RunRequest>) =>
  run(e.data).catch((err: unknown) => post({ type: 'error', message: err instanceof Error ? err.message : String(err) }));
