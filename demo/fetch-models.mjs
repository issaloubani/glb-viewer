// Downloads the CC0 models of demo/web-showroom, the project in the Marketplace screenshots and video.
// Usage: node demo/fetch-models.mjs
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Pinned commits, so the files match the published media.
const KHRONOS = 'https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Assets/e124e8d8d7330a5372bc2b4d00d39a4a9d7997ea/Models';
const THREE = 'https://raw.githubusercontent.com/mrdoob/three.js/fd2bd09ef84abb6c80d825066d193812aed1e1e4/examples/models/gltf';
const BOTTLE = [
  'WaterBottle.gltf',
  'WaterBottle.bin',
  'WaterBottle_baseColor.png',
  'WaterBottle_emissive.png',
  'WaterBottle_normal.png',
  'WaterBottle_occlusionRoughnessMetallic.png',
];

const files = {
  'AnimatedMorphCube.glb': `${KHRONOS}/AnimatedMorphCube/glTF-Binary/AnimatedMorphCube.glb`,
  'Robot.glb': `${THREE}/RobotExpressive/RobotExpressive.glb`,
  'SheenChair.glb': `${KHRONOS}/SheenChair/glTF-Binary/SheenChair.glb`,
  'ToyCar.glb': `${KHRONOS}/ToyCar/glTF-Binary/ToyCar.glb`,
  ...Object.fromEntries(BOTTLE.map((name) => [`WaterBottle/${name}`, `${KHRONOS}/WaterBottle/glTF/${name}`])),
};

const models = join(dirname(fileURLToPath(import.meta.url)), 'web-showroom', 'models');
for (const [path, url] of Object.entries(files)) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  const dest = join(models, path);
  await mkdir(dirname(dest), { recursive: true });
  await writeFile(dest, Buffer.from(await res.arrayBuffer()));
  console.log(`models/${path}`);
}
