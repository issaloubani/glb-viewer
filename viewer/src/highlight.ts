// window.glbViewer.highlight (docs/bridge.md): tints the meshes of one glTF material, mesh or node.
// The tint is an overlay child per mesh that shares its geometry (and skeleton, morph weights, instances),
// so model materials are never touched and removing the overlays restores the view exactly.
import * as THREE from 'three';
import type { GLTFParser } from 'three/addons/loaders/GLTFLoader.js';
import type { HighlightTarget } from './bridge';

type Associations = GLTFParser['associations'];

const KEYS = { material: 'materials', mesh: 'meshes', node: 'nodes' } as const;
const OPACITY = 0.45;
// polygonOffset pulls the tint in front of the surface it covers, so it does not z-fight.
const tint = new THREE.MeshBasicMaterial({
  color: 0xff9e2c,
  transparent: true,
  opacity: OPACITY,
  depthWrite: false,
  side: THREE.DoubleSide,
  polygonOffset: true,
  polygonOffsetFactor: -1,
  polygonOffsetUnits: -4,
});

let root: THREE.Object3D | null = null;
let associations: Associations | undefined;
let target: HighlightTarget = null;
const overlays: THREE.Mesh[] = [];

/** The model now shown. The current target is applied again, so a reload keeps the highlight. */
export function setHighlightModel(object: THREE.Object3D, map: Associations | undefined) {
  root = object;
  associations = map;
  apply();
}

/** Called from Kotlin; anything other than a known kind with an index >= 0 clears. */
export function highlight(value: unknown) {
  const { kind, index } = (value ?? {}) as { kind?: unknown; index?: unknown };
  const valid = typeof kind === 'string' && Object.hasOwn(KEYS, kind) && Number.isInteger(index) && (index as number) >= 0;
  target = valid ? { kind: kind as keyof typeof KEYS, index: index as number } : null;
  apply();
}

function apply() {
  for (const o of overlays.splice(0)) o.removeFromParent();
  if (!root || !associations || !target) return;
  const map = associations;
  const { kind, index } = target;
  const key = KEYS[kind];
  const meshes = new Set<THREE.Mesh>();
  root.traverse((o) => {
    if (kind === 'node') {
      if (map.get(o)?.nodes === index) o.traverse((c) => void ((c as THREE.Mesh).isMesh && meshes.add(c as THREE.Mesh)));
    } else if ((o as THREE.Mesh).isMesh) {
      const mesh = o as THREE.Mesh;
      const owners = kind === 'mesh' ? [mesh] : ([] as THREE.Material[]).concat(mesh.material);
      if (owners.some((x) => map.get(x)?.[key] === index)) meshes.add(mesh);
    }
  });
  for (const mesh of meshes) overlays.push(addOverlay(mesh));
}

// shortcut: only meshes get a tint, not glTF points or lines primitives; add matching overlays if real files need it.
function addOverlay(mesh: THREE.Mesh): THREE.Mesh {
  let overlay: THREE.Mesh;
  if (mesh instanceof THREE.SkinnedMesh) {
    const skinned = new THREE.SkinnedMesh(mesh.geometry, tint);
    skinned.bindMode = mesh.bindMode;
    skinned.bind(mesh.skeleton, mesh.bindMatrix);
    overlay = skinned;
  } else if (mesh instanceof THREE.InstancedMesh) {
    const instanced = new THREE.InstancedMesh(mesh.geometry, tint, mesh.count);
    instanced.instanceMatrix = mesh.instanceMatrix;
    overlay = instanced;
  } else {
    overlay = new THREE.Mesh(mesh.geometry, tint);
  }
  // Same array, so animated morph weights move the overlay too.
  overlay.morphTargetInfluences = mesh.morphTargetInfluences;
  overlay.morphTargetDictionary = mesh.morphTargetDictionary;
  overlay.frustumCulled = mesh.frustumCulled;
  overlay.raycast = () => {}; // picking tools must hit the model, not its highlight
  overlay.userData.highlight = true; // inspect.ts skips it, so display modes don't treat it as model geometry
  // Follows the model's wireframe state, whoever sets it; lines get full opacity to stay visible.
  overlay.onBeforeRender = () => {
    const wire = ([] as THREE.Material[]).concat(mesh.material).some((m) => (m as THREE.MeshBasicMaterial).wireframe === true);
    tint.wireframe = wire;
    tint.opacity = wire ? 1 : OPACITY;
  };
  mesh.add(overlay);
  return overlay;
}
