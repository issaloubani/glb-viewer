// Image to 3D (Beta) page. Contract: docs/image-to-3d.md. The pipeline runs in ./worker.ts.
import '../style.css';
import './generate.css';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { bridgeReady, send, type Theme } from '../bridge';
import { hasTransparency } from './helpers';
import type { RunRequest, WorkerMessage } from './worker';

declare global {
  interface Window {
    glbGenerate: { bridgeReady(): void; setTheme(theme: Theme): void; modelsReady(): void; modelsFailed(message: string): void };
  }
}

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const params = new URLSearchParams(location.search);
const imageName = params.get('image') ?? '';
const imageUrl = new URL('../model/' + encodeURIComponent(imageName), location.href).href;
const root = document.documentElement;

window.glbGenerate = {
  bridgeReady,
  setTheme(theme) {
    for (const k of ['bg', 'fg'] as const) {
      const hex = /^#?([0-9a-f]{6})$/i.exec(String(theme?.[k] ?? ''))?.[1];
      if (hex) root.style.setProperty(`--${k}`, `#${hex}`);
    }
    if (typeof theme?.dark === 'boolean') root.dataset.theme = theme.dark ? 'dark' : 'light';
  },
  modelsReady: showGenerator,
  modelsFailed(message) {
    $('setup-status').textContent = message;
    setSetupBusy(false);
  },
};

// ---- Model download / import ----

function setSetupBusy(busy: boolean) {
  for (const id of ['download', 'import']) $<HTMLButtonElement>(id).disabled = busy;
}
for (const [id, type] of [['download', 'downloadModels'], ['import', 'importModels']] as const)
  $(id).addEventListener('click', () => {
    setSetupBusy(true);
    $('setup-status').textContent = `${type === 'downloadModels' ? 'Downloading' : 'Importing'}… progress is shown in the IDE status bar.`;
    send({ type });
  });

// ---- Generator ----

const source = $<HTMLImageElement>('source'), rmbg = $<HTMLInputElement>('rmbg');
source.onload = () => {
  const g = Object.assign(document.createElement('canvas'), { width: source.naturalWidth, height: source.naturalHeight }).getContext('2d')!;
  g.drawImage(source, 0, 0);
  if (!hasTransparency(g.getImageData(0, 0, source.naturalWidth, source.naturalHeight).data)) return;
  rmbg.checked = false;
  rmbg.disabled = true;
  $('rmbg-label').textContent = 'Remove background (not needed: the image is already transparent)';
};
source.onerror = () => fail(`Couldn't load the image ${imageName}.`);

function showGenerator() {
  $('setup').hidden = true;
  $('generator').hidden = false;
  if (!source.src) source.src = imageUrl;
}
if (params.get('models') === '0') $('setup').hidden = false;
else showGenerator();

$('notify').addEventListener('click', (e) => {
  e.preventDefault();
  send({ type: 'notifyCloud' });
});

let worker: Worker | undefined, glb: ArrayBuffer | undefined, triangles = 0, started = 0;
let ep = 'WebGPU';

function setRunning(running: boolean) {
  $<HTMLButtonElement>('generate').disabled = running;
  $('cancel').hidden = !running;
  $<HTMLFieldSetElement>('options').disabled = running;
}

function fail(message: string) {
  $('error').textContent = message;
  $('error').hidden = false;
  $('progress').textContent = '';
  send({ type: 'log', level: 'error', message: 'Image to 3D: ' + message });
}

$('generate').addEventListener('click', () => {
  $('error').hidden = true;
  $('stats').textContent = '';
  $('save').hidden = true;
  setRunning(true);
  started = performance.now();
  worker ??= createWorker();
  const request: RunRequest = { imageUrl, removeBackground: rmbg.checked, resolution: Number($<HTMLSelectElement>('quality').value), bakeTexture: $<HTMLInputElement>('bake').checked };
  worker.postMessage(request);
});

$('cancel').addEventListener('click', () => {
  worker?.terminate(); // models reload on the next run
  worker = undefined;
  setRunning(false);
  $('progress').textContent = 'Cancelled.';
});

$('save').addEventListener('click', () => {
  if (glb) send({ type: 'generated', glbBase64: base64(new Uint8Array(glb)), triangles });
});

function createWorker() {
  const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  w.onmessage = ({ data: m }: MessageEvent<WorkerMessage>) => {
    switch (m.type) {
      case 'progress':
        $('progress').textContent = m.text;
        break;
      case 'ep':
        ep = m.ep === 'webgpu' ? 'WebGPU' : 'CPU (WASM)';
        $('cpu').hidden = m.ep === 'webgpu';
        if (m.reason) $('cpu').title = m.reason;
        break;
      case 'input':
        $<HTMLCanvasElement>('input').getContext('2d')!.drawImage(m.image, 0, 0);
        m.image.close();
        break;
      case 'done':
        glb = m.glb;
        triangles = m.triangles;
        setRunning(false);
        $('progress').textContent = `Done in ${seconds(performance.now() - started)}. Drag to orbit.`;
        $('stats').textContent = [`${triangles.toLocaleString()} triangles`, `${ep}`, ...m.timings.map(([k, ms]) => `${k} ${seconds(ms)}`)].join(' · ');
        $('save').hidden = false;
        show(glb);
        break;
      case 'error':
        setRunning(false);
        fail(m.message);
        break;
    }
  };
  w.onerror = (e) => {
    setRunning(false);
    fail(e.message || 'The generator stopped unexpectedly.');
  };
  return w;
}

const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

/** Base64 of bytes, in chunks: String.fromCharCode(...all) overflows the call stack on big meshes. */
function base64(bytes: Uint8Array) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

// ---- Result preview ----

let view: { renderer: THREE.WebGLRenderer; scene: THREE.Scene; camera: THREE.PerspectiveCamera; controls: OrbitControls } | undefined;
let shown: THREE.Object3D | undefined;

function show(data: ArrayBuffer) {
  view ??= createView();
  new GLTFLoader().parse(data.slice(0), '', ({ scene: model }) => {
    if (shown) view!.scene.remove(shown);
    shown = model;
    view!.scene.add(model);
    const sphere = new THREE.Box3().setFromObject(model).getBoundingSphere(new THREE.Sphere());
    view!.controls.target.copy(sphere.center);
    view!.camera.position.copy(sphere.center).add(new THREE.Vector3(0, 0.3, 1).setLength(sphere.radius * 3));
    view!.controls.update();
  }, (err) => fail(String(err?.message ?? err)));
}

function createView() {
  const el = $('viewport');
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(devicePixelRatio);
  el.appendChild(renderer.domElement);
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(40, 1, 0.01, 100);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  new ResizeObserver(() => {
    renderer.setSize(el.clientWidth, el.clientHeight, false);
    camera.aspect = el.clientWidth / Math.max(el.clientHeight, 1);
    camera.updateProjectionMatrix();
  }).observe(el);
  renderer.setAnimationLoop(() => {
    controls.update();
    renderer.render(scene, camera);
  });
  return { renderer, scene, camera, controls };
}
