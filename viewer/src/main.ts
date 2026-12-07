import './style.css';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { MTLLoader } from 'three/addons/loaders/MTLLoader.js';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { PLYLoader } from 'three/addons/loaders/PLYLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { bridgeReady, send, type Theme } from './bridge';

const SUPPORT_URL = 'https://github.com/issaloubani/glb-viewer#support-the-project';
const NEUTRAL_GREY = '#767676';
const VIEW_DIR = new THREE.Vector3(0.55, 0.4, 1).normalize();

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const root = document.documentElement;
const viewport = $('viewport');

const params = new URLSearchParams(location.search);
const modelName = params.get('model') ?? '';
const ext = (params.get('ext') || modelName.split('.').pop() || '').toLowerCase();
const modelUrl = new URL('../model/' + encodeURIComponent(modelName), location.href).href;
const modelDir = modelUrl.slice(0, modelUrl.lastIndexOf('/') + 1);

let dirty = true;
const invalidate = () => void (dirty = true);

// Defined before any model loads (docs/bridge.md).
window.glbViewer = { bridgeReady, reload: () => void load(true), setTheme };
send({ type: 'ready' });

// ---- Renderer, camera, environment ----

const renderer = (() => {
  try {
    return new THREE.WebGLRenderer({ antialias: true, alpha: true });
  } catch (e) {
    fail(`WebGL is not available: ${errorText(e)}`);
    throw e;
  }
})();
renderer.shadowMap.enabled = true;
viewport.prepend(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(40, 1, 0.01, 1000);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.autoRotateSpeed = 1.5;
controls.addEventListener('change', invalidate);

const pmrem = new THREE.PMREMGenerator(renderer);
const room = new RoomEnvironment();
scene.environment = pmrem.fromScene(room, 0.04).texture;
room.dispose();
pmrem.dispose();

const hemi = new THREE.HemisphereLight(0xffffff, 0x8a8a8a, 1.5);
const key = new THREE.DirectionalLight(0xffffff, 3);
scene.add(hemi, key, key.target);

// Ground: grid + shadow catcher. The light has intensity 0 so it adds a shadow without changing the lighting preset.
const stage = new THREE.Group();
const grid = new THREE.GridHelper(1, 20, 0x888888, 0x888888);
Object.assign(grid.material, { transparent: true, opacity: 0.35, depthWrite: false });
const ground = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ opacity: 0.3 }));
ground.receiveShadow = true;
const shadowLight = new THREE.DirectionalLight(0xffffff, 0);
shadowLight.castShadow = true;
shadowLight.shadow.mapSize.set(1024, 1024);
shadowLight.shadow.radius = 4;
stage.add(grid, ground, shadowLight, shadowLight.target);
stage.visible = true;
scene.add(stage);

const draco = new DRACOLoader().setDecoderPath('./draco/');
const ktx2 = new KTX2Loader().setTranscoderPath('./basis/').detectSupport(renderer);

// ---- Settings ----

const LIGHTING = { studio: [1, false, false], soft: [0.55, true, false], dark: [0.12, false, true] } as const;
const TONE = { aces: THREE.ACESFilmicToneMapping, agx: THREE.AgXToneMapping, neutral: THREE.NeutralToneMapping } as const;

const lightingSelect = $<HTMLSelectElement>('lighting');
const backgroundSelect = $<HTMLSelectElement>('background');
const toneSelect = $<HTMLSelectElement>('tone');

function applySettings() {
  const [env, soft, dark] = LIGHTING[lightingSelect.value as keyof typeof LIGHTING];
  scene.environmentIntensity = env;
  hemi.visible = soft;
  key.visible = dark;
  renderer.toneMapping = TONE[toneSelect.value as keyof typeof TONE];
  const mode = backgroundSelect.value;
  viewport.classList.toggle('checker', mode === 'transparent');
  const bg = mode === 'neutral' ? NEUTRAL_GREY : getComputedStyle(root).getPropertyValue('--bg').trim() || '#000';
  scene.background = mode === 'transparent' ? null : new THREE.Color(bg);
  invalidate();
}
for (const s of [lightingSelect, backgroundSelect, toneSelect]) s.addEventListener('change', applySettings);

function setTheme(theme: Theme) {
  for (const k of ['bg', 'fg'] as const) {
    const hex = /^#?([0-9a-f]{6})$/i.exec(String(theme?.[k] ?? ''))?.[1];
    if (hex) root.style.setProperty(`--${k}`, `#${hex}`);
  }
  if (typeof theme?.dark === 'boolean') root.dataset.theme = theme.dark ? 'dark' : 'light';
  applySettings();
}

function toggle(id: string, apply: (on: boolean) => void) {
  const button = $(id);
  button.addEventListener('click', () => {
    const on = button.getAttribute('aria-pressed') !== 'true';
    button.setAttribute('aria-pressed', String(on));
    apply(on);
    invalidate();
  });
}

let wireframe = false;
toggle('rotate', (on) => (controls.autoRotate = on));
toggle('wireframe', (on) => {
  wireframe = on;
  applyWireframe();
});
toggle('ground', (on) => (stage.visible = on));
$('frame').addEventListener('click', frame);
addEventListener('keydown', (e) => {
  const typing = e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement;
  if ((e.key === 'f' || e.key === 'F') && !typing && !e.ctrlKey && !e.metaKey && !e.altKey) frame();
});

$('screenshot').addEventListener('click', () => {
  renderer.render(scene, camera); // render and read in the same task: no preserveDrawingBuffer needed
  send({ type: 'screenshot', dataUrl: renderer.domElement.toDataURL('image/png') });
  $('flash').animate({ opacity: [1, 0] }, { duration: 400, easing: 'ease-out' });
});
$('support').addEventListener('click', () => send({ type: 'openUrl', url: SUPPORT_URL }));

// ---- Model loading ----

const loadingEl = $('loading');
const errorEl = $('error');
let model: THREE.Object3D | null = null;
let loadId = 0;

type Loaded = { object: THREE.Object3D; animations: THREE.AnimationClip[] };

async function parse(url: string, manager: THREE.LoadingManager, onProgress: (e: ProgressEvent) => void): Promise<Loaded> {
  switch (ext) {
    case 'glb':
    case 'gltf': {
      const loader = new GLTFLoader(manager).setDRACOLoader(draco).setKTX2Loader(ktx2).setMeshoptDecoder(MeshoptDecoder);
      const gltf = await loader.loadAsync(url, onProgress);
      return { object: gltf.scene ?? new THREE.Group(), animations: gltf.animations };
    }
    case 'obj': {
      const text = (await new THREE.FileLoader(manager).loadAsync(url, onProgress)) as string;
      const loader = new OBJLoader(manager);
      const materials = await loadMtl(text, manager);
      if (materials) loader.setMaterials(materials);
      const object = loader.parse(text);
      object.traverse((o) => {
        if (o instanceof THREE.Mesh) o.material = Array.isArray(o.material) ? o.material.map(toStandard) : toStandard(o.material);
      });
      return { object, animations: [] };
    }
    case 'stl': {
      const geometry = await new STLLoader(manager).loadAsync(url, onProgress);
      const material = new THREE.MeshStandardMaterial({ color: 0xbcbcbc, roughness: 0.5, metalness: 0.1, vertexColors: geometry.hasAttribute('color') });
      return { object: new THREE.Mesh(geometry, material), animations: [] };
    }
    case 'ply': {
      const geometry = await new PLYLoader(manager).loadAsync(url, onProgress);
      if (geometry.index) return { object: meshOf(geometry), animations: [] };
      // No faces: a point cloud. Points are sized in world units, finer the denser the cloud.
      geometry.computeBoundingSphere();
      const r = geometry.boundingSphere?.radius || 1;
      const size = r * THREE.MathUtils.clamp(2 / Math.sqrt(geometry.attributes.position.count), 0.002, 0.05);
      const vertexColors = geometry.hasAttribute('color');
      return { object: new THREE.Points(geometry, new THREE.PointsMaterial({ size, color: vertexColors ? 0xffffff : 0xbcbcbc, vertexColors })), animations: [] };
    }
    case 'json': {
      // three.js JSON model: Object/Scene format, or a single BufferGeometry.
      const json = JSON.parse((await new THREE.FileLoader(manager).loadAsync(url, onProgress)) as string);
      if (json?.metadata?.type === 'BufferGeometry') return { object: meshOf(new THREE.BufferGeometryLoader(manager).parse(json)), animations: [] };
      const object = await new THREE.ObjectLoader(manager).setResourcePath(modelDir).parseAsync(json);
      // The three.js editor stores clips on the object that owns them, not always on the root.
      const animations = new Set<THREE.AnimationClip>();
      object.traverse((o) => o.animations.forEach((c) => animations.add(c)));
      return { object, animations: [...animations] };
    }
    default:
      throw new Error(`Unsupported file type ".${ext}". Supported: .glb, .gltf, .obj, .stl, .ply, three.js .json`);
  }
}

// The OBJ names its material library (`mtllib`). A missing or broken .mtl falls back to default materials.
// shortcut: only the first mtllib is loaded; merge several libraries if real files need it.
async function loadMtl(objText: string, manager: THREE.LoadingManager): Promise<MTLLoader.MaterialCreator | null> {
  const name = /^mtllib\s+(.+?)\s*$/m.exec(objText)?.[1];
  if (!name) return null;
  try {
    const materials = await new MTLLoader(manager).loadAsync(new URL(name, modelDir).href);
    materials.preload();
    return materials;
  } catch (e) {
    send({ type: 'log', level: 'warn', message: `Material library ${name} not loaded: ${errorText(e)}` });
    return null;
  }
}

// OBJ/MTL materials are Phong, which ignores the environment map and renders black under IBL.
function toStandard(m: THREE.Material): THREE.Material {
  if (!(m instanceof THREE.MeshPhongMaterial)) return m;
  m.dispose();
  return new THREE.MeshStandardMaterial({
    name: m.name,
    color: m.color,
    map: m.map,
    normalMap: m.normalMap,
    alphaMap: m.alphaMap,
    emissive: m.emissive,
    emissiveMap: m.emissiveMap,
    opacity: m.opacity,
    transparent: m.transparent,
    side: m.side,
    vertexColors: m.vertexColors,
    flatShading: m.flatShading,
    roughness: 0.6,
  });
}

// A bare geometry (PLY, three.js BufferGeometry) as a grey mesh, or white so its vertex colours show unchanged.
function meshOf(geometry: THREE.BufferGeometry): THREE.Mesh {
  if (!geometry.hasAttribute('normal')) geometry.computeVertexNormals();
  const vertexColors = geometry.hasAttribute('color');
  return new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: vertexColors ? 0xffffff : 0xbcbcbc, roughness: 0.5, metalness: 0.1, vertexColors }));
}

async function load(reload = false) {
  const id = ++loadId;
  const manager = new THREE.LoadingManager();
  if (reload) {
    // Cache-bust the model and the files it references (.bin, textures), not decoders or blob: URLs.
    const v = `v=${Date.now()}`;
    manager.setURLModifier((u) => (u.startsWith(modelDir) ? `${u}${u.includes('?') ? '&' : '?'}${v}` : u));
  }
  loadingEl.classList.toggle('quiet', reload && !!model);
  showProgress(null);
  loadingEl.hidden = false;
  try {
    const { object, animations } = await parse(modelUrl, manager, (e) => {
      if (id === loadId) showProgress(e.lengthComputable && e.total ? e.loaded / e.total : null);
    });
    if (id !== loadId) return dispose(object);
    const first = !model;
    if (model) {
      scene.remove(model);
      dispose(model);
    }
    model = object;
    object.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) o.castShadow = true;
    });
    scene.add(object);
    applyWireframe();
    measure(object);
    if (first) frame(); // reload keeps the camera where the user left it
    setAnimations(object, animations);
    const stats = countStats(object, animations.length);
    showStats(stats);
    errorEl.hidden = true;
    send({ type: 'loaded', stats });
  } catch (e) {
    if (id === loadId) fail(errorText(e));
  } finally {
    if (id === loadId) loadingEl.hidden = true;
    invalidate();
  }
}

function showProgress(fraction: number | null) {
  const pct = fraction === null ? null : Math.round(fraction * 100);
  loadingEl.classList.toggle('indeterminate', pct === null);
  $('progress-bar').style.width = pct === null ? '' : `${pct}%`;
  $('loading-text').textContent = pct === 100 ? `Processing ${modelName}…` : `Loading ${modelName}…${pct === null ? '' : ` ${pct}%`}`;
}

function fail(message: string) {
  $('error-title').textContent = modelName ? `Couldn't open ${modelName}` : "Couldn't open model";
  $('error-message').textContent = message;
  $('error').hidden = false;
  send({ type: 'error', message });
}

// Errors arrive as Error, DOM Event (image load) or plain objects (Draco worker: { error }).
function errorText(e: unknown): string {
  if (e instanceof Event) return `Failed to load a resource (${e.type}).`;
  const text = (e as { message?: unknown; error?: unknown } | null)?.message ?? (e as { error?: unknown } | null)?.error;
  return typeof text === 'string' ? text : String(e);
}

function materialsOf(o: THREE.Object3D): THREE.Material[] {
  const m = (o as THREE.Mesh).material;
  return m ? ([] as THREE.Material[]).concat(m) : [];
}

function texturesOf(m: THREE.Material): THREE.Texture[] {
  return Object.values(m).filter((v): v is THREE.Texture => v instanceof THREE.Texture);
}

function dispose(object: THREE.Object3D) {
  object.traverse((o) => {
    (o as THREE.Mesh).geometry?.dispose();
    for (const m of materialsOf(o)) {
      for (const t of texturesOf(m)) t.dispose();
      m.dispose();
    }
  });
}

function applyWireframe() {
  model?.traverse((o) => {
    for (const m of materialsOf(o)) if ('wireframe' in m) m.wireframe = wireframe;
  });
}

// The IDE renders the page off-screen, which clips a native <select> popup to the view. A select at the
// bottom edge opens this menu above itself on click instead; the keyboard still works on the select.
function openUpwards(select: HTMLSelectElement) {
  let menu: HTMLDivElement | null = null;
  const close = () => {
    menu?.remove();
    menu = null;
  };
  select.addEventListener('mousedown', (e) => {
    e.preventDefault();
    if (menu) return close();
    select.focus();
    menu = document.createElement('div');
    menu.className = 'menu';
    menu.setAttribute('role', 'listbox');
    for (const option of select.options) {
      const item = menu.appendChild(document.createElement('div'));
      item.className = 'menu-item';
      item.setAttribute('role', 'option');
      item.setAttribute('aria-selected', String(option.selected));
      item.textContent = option.text;
      item.addEventListener('mousedown', (ev) => ev.preventDefault()); // keeps focus, so blur does not close first
      item.addEventListener('click', () => {
        select.value = option.value;
        select.dispatchEvent(new Event('change'));
        close();
      });
    }
    const r = select.getBoundingClientRect();
    Object.assign(menu.style, {
      left: `${r.left}px`,
      bottom: `${innerHeight - r.top + 2}px`,
      minWidth: `${r.width}px`,
      maxHeight: `${r.top - 8}px`,
    });
    document.body.append(menu);
  });
  select.addEventListener('blur', close);
  select.addEventListener('keydown', close);
}

// ---- Framing ----

const box = new THREE.Box3();
const sphere = new THREE.Sphere(new THREE.Vector3(), 1);

// Fits near/far, zoom limits, ground and lights to the model size (tiny or huge).
function measure(object: THREE.Object3D) {
  box.setFromObject(object);
  if (box.isEmpty()) box.setFromCenterAndSize(new THREE.Vector3(), new THREE.Vector3(1, 1, 1));
  box.getBoundingSphere(sphere);
  const r = (sphere.radius ||= 1);
  camera.near = r / 100;
  camera.far = r * 200;
  camera.updateProjectionMatrix();
  controls.maxDistance = r * 40;

  stage.position.set(sphere.center.x, box.min.y, sphere.center.z);
  grid.scale.setScalar(r * 6);
  ground.scale.setScalar(r * 6);
  ground.position.y = -r * 0.002;
  shadowLight.position.set(r * 0.4, r * 3, r * 0.3);
  const cam = shadowLight.shadow.camera;
  [cam.left, cam.right, cam.bottom, cam.top, cam.near, cam.far] = [-1.5 * r, 1.5 * r, -1.5 * r, 1.5 * r, r * 0.1, r * 6];
  cam.updateProjectionMatrix();
  key.position.copy(sphere.center).add(new THREE.Vector3(2, 2.8, 2.4).multiplyScalar(r));
  key.target.position.copy(sphere.center);
}

// Fits the 8 box corners rather than the bounding sphere, which leaves flat or long models small.
function frame() {
  const tanV = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
  const tanH = tanV * camera.aspect;
  const right = new THREE.Vector3().crossVectors(camera.up, VIEW_DIR).normalize();
  const up = new THREE.Vector3().crossVectors(VIEW_DIR, right);
  const p = new THREE.Vector3();
  let distance = 0;
  for (const x of [box.min.x, box.max.x]) {
    for (const y of [box.min.y, box.max.y]) {
      for (const z of [box.min.z, box.max.z]) {
        p.set(x, y, z).sub(sphere.center);
        const depth = p.dot(VIEW_DIR); // towards the camera
        distance = Math.max(distance, depth + Math.abs(p.dot(right)) / tanH, depth + Math.abs(p.dot(up)) / tanV);
      }
    }
  }
  camera.position.copy(sphere.center).addScaledVector(VIEW_DIR, distance * 1.1);
  controls.target.copy(sphere.center);
  controls.update();
  invalidate();
}

// ---- Stats ----

type Stats = { triangles: number; vertices: number; meshes: number; materials: number; textures: number; animations: number };
const STAT_LABELS: [keyof Stats, string][] = [
  ['triangles', 'triangle'],
  ['vertices', 'vertex'],
  ['meshes', 'mesh'],
  ['materials', 'material'],
  ['textures', 'texture'],
  ['animations', 'animation'],
];

function countStats(object: THREE.Object3D, animations: number): Stats {
  let triangles = 0;
  let vertices = 0;
  let meshes = 0;
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();
  object.traverse((o) => {
    const mesh = o as THREE.Mesh;
    // A point cloud has no triangles: its points count as vertices.
    if ((o as THREE.Points).isPoints) {
      vertices += (o as THREE.Points).geometry.attributes.position?.count ?? 0;
      for (const m of materialsOf(o)) materials.add(m);
    }
    if (!mesh.isMesh) return;
    const instances = (o as THREE.InstancedMesh).isInstancedMesh ? (o as THREE.InstancedMesh).count : 1;
    const g = mesh.geometry;
    meshes++;
    vertices += (g.attributes.position?.count ?? 0) * instances;
    triangles += Math.floor(((g.index ?? g.attributes.position)?.count ?? 0) / 3) * instances;
    for (const m of materialsOf(o)) {
      materials.add(m);
      for (const t of texturesOf(m)) textures.add(t);
    }
  });
  return { triangles, vertices, meshes, materials: materials.size, textures: textures.size, animations };
}

function showStats(stats: Stats) {
  $('stats').replaceChildren(
    ...STAT_LABELS.map(([k, one]) => {
      const span = document.createElement('span');
      const b = document.createElement('b');
      b.textContent = stats[k].toLocaleString();
      span.append(b, ` ${stats[k] === 1 ? one : k}`);
      return span;
    }),
  );
}

// ---- Animations ----

const animBar = $('anim');
const clipSelect = $<HTMLSelectElement>('clip');
const playButton = $('play');
const scrub = $<HTMLInputElement>('scrub');
const speedSelect = $<HTMLSelectElement>('speed');
const loopButton = $('loop');
let mixer: THREE.AnimationMixer | null = null;
let action: THREE.AnimationAction | null = null;
let clips: THREE.AnimationClip[] = [];
let scrubbing = false;

const looping = () => loopButton.getAttribute('aria-pressed') === 'true';

function setAnimations(object: THREE.Object3D, list: THREE.AnimationClip[]) {
  const prev = action && { name: action.getClip().name, time: action.time, paused: action.paused };
  mixer?.stopAllAction();
  action = null;
  clips = list;
  mixer = list.length ? new THREE.AnimationMixer(object) : null;
  animBar.hidden = !list.length;
  clipSelect.replaceChildren(...list.map((c, i) => new Option(c.name || `Animation ${i + 1}`, String(i))));
  if (!list.length) return;
  const i = Math.max(0, list.findIndex((c) => c.name === prev?.name));
  clipSelect.value = String(i);
  playClip(i);
  if (action && prev && clips[i].name === prev.name) Object.assign(action, { time: prev.time, paused: prev.paused });
  syncTimeline();
}

function playClip(i: number) {
  if (!mixer) return;
  action?.stop();
  action = mixer.clipAction(clips[i]);
  action.clampWhenFinished = true;
  action.setLoop(looping() ? THREE.LoopRepeat : THREE.LoopOnce, Infinity).play();
  mixer.timeScale = Number(speedSelect.value);
  scrub.max = String(clips[i].duration);
  syncTimeline();
  invalidate();
}

function syncTimeline() {
  if (!action) return;
  if (!scrubbing) scrub.value = String(action.time);
  $('time').textContent = `${action.time.toFixed(2)} / ${action.getClip().duration.toFixed(2)} s`;
  const playing = !action.paused;
  if (playButton.classList.contains('playing') !== playing) {
    playButton.classList.toggle('playing', playing);
    playButton.setAttribute('aria-label', playing ? 'Pause' : 'Play');
  }
}

clipSelect.addEventListener('change', () => playClip(Number(clipSelect.value)));
playButton.addEventListener('click', () => {
  if (!action) return;
  // A finished one-shot clip restarts from the beginning.
  if (action.paused && !looping() && action.time >= action.getClip().duration) action.reset();
  else action.paused = !action.paused;
  syncTimeline();
  invalidate();
});
speedSelect.addEventListener('change', () => mixer && (mixer.timeScale = Number(speedSelect.value)));
openUpwards(clipSelect);
openUpwards(speedSelect);
toggle('loop', (on) => action?.setLoop(on ? THREE.LoopRepeat : THREE.LoopOnce, Infinity));
scrub.addEventListener('pointerdown', () => (scrubbing = true));
addEventListener('pointerup', () => (scrubbing = false));
scrub.addEventListener('input', () => {
  if (!action || !mixer) return;
  action.time = Number(scrub.value);
  mixer.update(0);
  syncTimeline();
  invalidate();
});

// ---- Resize and render loop (renders only when something changed) ----

function resize() {
  const { clientWidth: w, clientHeight: h } = viewport;
  if (!w || !h) return;
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.render(scene, camera); // resizing clears the canvas; repaint now to avoid a blank frame
}
new ResizeObserver(resize).observe(viewport);

let last = performance.now();
renderer.setAnimationLoop((t) => {
  const dt = Math.min((t - last) / 1000, 0.1);
  last = t;
  if (controls.update(dt)) dirty = true;
  if (mixer && action && !action.paused && !scrubbing) {
    mixer.update(dt);
    syncTimeline();
    dirty = true;
  }
  if (!dirty) return;
  dirty = false;
  renderer.render(scene, camera);
});

$('file').textContent = $('file').title = modelName;
applySettings();
resize();
if (modelName) void load();
else fail('No model file was given.');
