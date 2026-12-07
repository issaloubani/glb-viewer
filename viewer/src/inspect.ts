import * as THREE from 'three';

type Context = {
  scene: THREE.Scene;
  camera: THREE.Camera;
  canvas: HTMLCanvasElement;
  ext: string;
  invalidate: () => void;
  toggle: (id: string, apply: (on: boolean) => void) => void;
};

// Normal lines are built on the CPU, so meshes past this vertex budget are skipped.
const NORMALS_CAP = 250_000;
const CLICK_SLOP_PX = 4;
const TOGGLES = ['normals', 'axes', 'bbox', 'measure'] as const;

export function initInspect({ scene, camera, canvas, ext, invalidate, toggle }: Context) {
  const unit = ext === 'glb' || ext === 'gltf' ? 'm' : 'units'; // glTF is in metres; OBJ/STL/PLY carry no unit
  const fmt = (n: number) => n.toLocaleString(undefined, { maximumSignificantDigits: 4 });
  const displaySelect = document.getElementById('display') as HTMLSelectElement;
  const viewport = canvas.parentElement!;
  const info = viewport.appendChild(document.createElement('div'));
  const label = viewport.appendChild(document.createElement('div'));
  info.className = 'inspect-info';
  label.className = 'measure-label';
  info.hidden = label.hidden = true;

  const on = { normals: false, axes: false, bbox: false, measure: false };
  // Overlays live outside the model, so framing, stats and the model's dispose never see them.
  const overlays = new THREE.Group();
  const pointsMaterial = new THREE.PointsMaterial({ color: 0x6ea0ff, size: 2, sizeAttenuation: false });
  const normalsMaterial = new THREE.LineBasicMaterial({ color: 0x3fd0c9 });
  const box = new THREE.Box3();
  const sphere = new THREE.Sphere();
  const axes = new THREE.AxesHelper();
  const bboxHelper = new THREE.Box3Helper(box, 0xb48cff);
  axes.visible = bboxHelper.visible = false;
  const hidden: THREE.Mesh[] = [];
  const owned: THREE.BufferGeometry[] = []; // overlay geometry to dispose on rebuild
  const p = new THREE.Vector3();
  const tip = new THREE.Vector3();
  let model: THREE.Object3D | null = null;
  let notes: string[] = [];
  let points: THREE.Vector3[] = []; // measure ends

  function rebuild() {
    for (const g of owned.splice(0)) g.dispose();
    overlays.clear();
    for (const m of hidden) m.layers.set(0);
    hidden.length = 0;
    notes = [];
    const mode = displaySelect.value;
    let budget = NORMALS_CAP;
    let skipped = 0;
    let missing = 0;
    model?.traverse((o) => {
      if (o.userData.highlight) return; // highlight.ts overlay, not part of the model
      const mesh = o as THREE.Mesh;
      for (const m of ([] as THREE.Material[]).concat(mesh.material ?? [])) if ('wireframe' in m) m.wireframe = mode === 'wireframe';
      if ((o as THREE.InstancedMesh).isInstancedMesh) return; // overlays would show only the first instance
      if (mode === 'points' && mesh.isMesh) {
        mesh.layers.set(1); // hides the mesh (camera sees layer 0) but not its child nodes, unlike visible = false
        hidden.push(mesh);
        const geometry = (o as THREE.SkinnedMesh).isSkinnedMesh ? posedPoints(o as THREE.SkinnedMesh) : mesh.geometry;
        follow(new THREE.Points(geometry, pointsMaterial), mesh).morphTargetInfluences = mesh.morphTargetInfluences;
      }
      if (on.normals && mesh.geometry) {
        const { position, normal } = mesh.geometry.attributes;
        if (!normal) missing += mesh.isMesh ? 1 : 0;
        else if (position.count > budget) skipped++;
        else {
          budget -= position.count;
          const length = (sphere.radius * 0.025) / (mesh.matrixWorld.getMaxScaleOnAxis() || 1);
          follow(new THREE.LineSegments(normalLines(mesh, length), normalsMaterial), mesh);
        }
      }
    });
    const meshes = (n: number) => `${n} mesh${n === 1 ? '' : 'es'}`;
    if (missing) notes.push(`No vertex normals on ${meshes(missing)}`);
    if (skipped) notes.push(`Normals hidden on ${meshes(skipped)} (over ${fmt(NORMALS_CAP)} vertices)`);
    axes.visible = !!model && on.axes;
    bboxHelper.visible = !!model && on.bbox && !box.isEmpty();
    if (bboxHelper.visible) {
      const size = box.getSize(new THREE.Vector3());
      notes.unshift(`W ${fmt(size.x)} × H ${fmt(size.y)} × D ${fmt(size.z)} ${unit}`);
    }
    showInfo();
  }

  // Sharing the mesh's world matrix (and morph weights for points) makes an overlay follow node and morph
  // animation with no per-frame code. Skinned meshes are baked, so they keep the pose they had when built.
  function follow<T extends THREE.Object3D>(o: T, mesh: THREE.Object3D): T {
    o.matrixAutoUpdate = o.matrixWorldAutoUpdate = false;
    o.matrixWorld = mesh.matrixWorld;
    overlays.add(o);
    return o;
  }

  // Points and lines cannot run the skinning shader, so skinned vertices are posed on the CPU.
  function posedPoints(mesh: THREE.SkinnedMesh) {
    const count = mesh.geometry.attributes.position.count;
    const array = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) mesh.getVertexPosition(i, p).toArray(array, i * 3);
    return own(array);
  }

  function normalLines(mesh: THREE.Mesh, length: number) {
    const { position, normal } = mesh.geometry.attributes;
    const skinned = (mesh as THREE.SkinnedMesh).isSkinnedMesh ? (mesh as THREE.SkinnedMesh) : null;
    const array = new Float32Array(position.count * 6);
    for (let i = 0; i < position.count; i++) {
      p.fromBufferAttribute(position, i);
      tip.fromBufferAttribute(normal, i).normalize().multiplyScalar(length).add(p);
      skinned?.applyBoneTransform(i, p);
      skinned?.applyBoneTransform(i, tip);
      p.toArray(array, i * 6);
      tip.toArray(array, i * 6 + 3);
    }
    return own(array);
  }

  function own(array: Float32Array) {
    const geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(array, 3));
    owned.push(geometry);
    return geometry;
  }

  function showInfo() {
    const lines = on.measure && points.length < 2 ? [...notes, 'Click two points on the model'] : notes;
    info.textContent = lines.join('\n');
    info.hidden = !lines.length;
    invalidate();
  }

  // ---- Measure ----

  const ink = { color: 0xf0506e, depthTest: false, transparent: true };
  const positions = new THREE.BufferAttribute(new Float32Array(6), 3);
  const measureGeometry = new THREE.BufferGeometry().setAttribute('position', positions);
  measureGeometry.setDrawRange(0, 0);
  const ends = new THREE.Points(measureGeometry, new THREE.PointsMaterial({ ...ink, size: 7, sizeAttenuation: false }));
  const line = new THREE.Line(measureGeometry, new THREE.LineBasicMaterial(ink));
  for (const o of [ends, line]) Object.assign(o, { frustumCulled: false, renderOrder: 1 });
  scene.add(overlays, axes, bboxHelper, ends, line);

  function setPoints(list: THREE.Vector3[]) {
    points = list;
    list.forEach((v, i) => positions.setXYZ(i, v.x, v.y, v.z));
    positions.needsUpdate = true;
    measureGeometry.setDrawRange(0, list.length);
    label.hidden = list.length < 2;
    if (list.length === 2) label.textContent = `${fmt(list[0].distanceTo(list[1]))} ${unit}`;
    showInfo();
  }

  // Keeps the distance label on the line's midpoint every time the scene renders.
  const mid = new THREE.Vector3();
  line.onBeforeRender = (_renderer, _scene, cam) => {
    if (points.length < 2) return;
    mid.addVectors(points[0], points[1]).multiplyScalar(0.5).project(cam);
    label.style.visibility = mid.z > 1 ? 'hidden' : ''; // behind the camera
    label.style.left = `${((mid.x + 1) / 2) * canvas.clientWidth}px`;
    label.style.top = `${((1 - mid.y) / 2) * canvas.clientHeight}px`;
  };

  const raycaster = new THREE.Raycaster();
  raycaster.layers.enableAll(); // points mode moves meshes to layer 1
  const shown = (o: THREE.Object3D | null): boolean => !o || (o.visible && shown(o.parent)); // the raycaster ignores visibility
  let down: { x: number; y: number } | null = null;
  canvas.addEventListener('pointerdown', (e) => (down = on.measure && e.button === 0 ? { x: e.clientX, y: e.clientY } : null));
  canvas.addEventListener('pointerup', (e) => {
    // A drag belongs to OrbitControls; only a click places a point.
    if (!down || !model || Math.hypot(e.clientX - down.x, e.clientY - down.y) > CLICK_SLOP_PX) return;
    const r = canvas.getBoundingClientRect();
    raycaster.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, ((r.top - e.clientY) / r.height) * 2 + 1), camera);
    const hit = raycaster.intersectObject(model, true).find((h) => shown(h.object));
    if (hit) setPoints(points.length === 1 ? [points[0], hit.point] : [hit.point]);
  });

  // ---- Controls ----

  for (const k of ['normals', 'axes', 'bbox'] as const) {
    toggle(k, (v) => {
      on[k] = v;
      rebuild();
    });
  }
  toggle('measure', (v) => {
    on.measure = v;
    canvas.style.cursor = v ? 'crosshair' : '';
    setPoints([]);
  });
  displaySelect.addEventListener('change', rebuild);

  addEventListener('keydown', (e) => {
    const typing = e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement;
    if (typing || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'm' || e.key === 'M' || (e.key === 'Escape' && on.measure)) document.getElementById('measure')!.click();
  });

  // R in the viewer resets view and settings (dispatched by the reset feature).
  addEventListener('glbviewer:reset', () => {
    for (const id of TOGGLES) if (on[id]) document.getElementById(id)!.click();
    displaySelect.value = 'shaded';
    rebuild();
  });

  return {
    // Call after every (re)load: rebuilds the overlays for the new model with the current settings.
    setModel(object: THREE.Object3D) {
      model = object;
      box.setFromObject(object);
      box.getBoundingSphere(sphere);
      if (!(sphere.radius > 0)) sphere.radius = 1;
      axes.scale.setScalar(sphere.radius * 1.5);
      raycaster.params.Points.threshold = raycaster.params.Line.threshold = sphere.radius * 0.01;
      rebuild();
    },
  };
}
