// Writes small test models into fixtures/: cube.glb (embedded texture, 2 animation clips),
// cube.gltf + cube.bin + cube.png (external resources), cube.obj + cube.mtl and cube.stl.
// Everything is generated here, nothing is downloaded. Run: npm run fixtures
import { mkdirSync, writeFileSync } from 'node:fs';
import { crc32, deflateSync } from 'node:zlib';
import assert from 'node:assert/strict';

const out = new URL('../fixtures/', import.meta.url);
mkdirSync(out, { recursive: true });
const write = (name, data) => writeFileSync(new URL(name, out), data);

// Each face: normal n, right u, up v, with u x v = n so the quads wind counter-clockwise from outside.
const FACES = [
  [[1, 0, 0], [0, 0, -1], [0, 1, 0]],
  [[-1, 0, 0], [0, 0, 1], [0, 1, 0]],
  [[0, 1, 0], [1, 0, 0], [0, 0, -1]],
  [[0, -1, 0], [1, 0, 0], [0, 0, 1]],
  [[0, 0, 1], [1, 0, 0], [0, 1, 0]],
  [[0, 0, -1], [-1, 0, 0], [0, 1, 0]],
];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
for (const [n, u, v] of FACES) assert.deepEqual(cross(u, v).map((x) => x + 0), n);

const CORNERS = [[-1, -1], [1, -1], [1, 1], [-1, 1]]; // bottom-left, bottom-right, top-right, top-left
const positions = [], normals = [], uvs = [], indices = [];
FACES.forEach(([n, u, v], f) => {
  for (const [a, b] of CORNERS) {
    positions.push(...n.map((x, i) => (x + a * u[i] + b * v[i]) / 2));
    normals.push(...n);
    uvs.push((a + 1) / 2, (1 - b) / 2); // glTF UV origin is top-left
  }
  const o = f * 4;
  indices.push(o, o + 1, o + 2, o, o + 2, o + 3);
});

// Clip "Spin": one turn around Y in 3 s (4 keys so slerp never takes the short way round).
const spinTimes = [0, 1, 2, 3];
const spinRotations = spinTimes.flatMap((t) => [0, Math.sin((t * Math.PI) / 3), 0, Math.cos((t * Math.PI) / 3)]);
// Clip "Bounce": up and down in 1 s.
const bounceTimes = [0, 0.5, 1];
const bounceTranslations = [0, 0, 0, 0, 0.5, 0, 0, 0, 0];

function png(size, cell) {
  const row = size * 3 + 1;
  const raw = Buffer.alloc(row * size);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) raw.fill(((x / cell) ^ (y / cell)) & 1 ? 190 : 255, y * row + 1 + x * 3, y * row + 4 + x * 3);
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const len = Buffer.alloc(4), crc = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([len, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr.set([8, 2, 0, 0, 0], 8); // 8-bit RGB
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const image = png(64, 8);

const pad4 = (buf, byte = 0) => Buffer.concat([buf, Buffer.alloc((4 - (buf.length % 4)) % 4, byte)]);
const views = [];
const parts = [];
let offset = 0;
function view(buf, target) {
  const data = pad4(buf);
  views.push({ buffer: 0, byteOffset: offset, byteLength: buf.length, ...(target && { target }) });
  parts.push(data);
  offset += data.length;
  return views.length - 1;
}
const f32 = (a) => Buffer.from(new Float32Array(a).buffer);
const minMax = (a, n) => ({
  min: [...Array(n)].map((_, i) => Math.min(...a.filter((_, j) => j % n === i))),
  max: [...Array(n)].map((_, i) => Math.max(...a.filter((_, j) => j % n === i))),
});

const accessors = [
  { bufferView: view(f32(positions), 34962), componentType: 5126, count: 24, type: 'VEC3', ...minMax(positions, 3) },
  { bufferView: view(f32(normals), 34962), componentType: 5126, count: 24, type: 'VEC3' },
  { bufferView: view(f32(uvs), 34962), componentType: 5126, count: 24, type: 'VEC2' },
  { bufferView: view(Buffer.from(new Uint16Array(indices).buffer), 34963), componentType: 5123, count: 36, type: 'SCALAR' },
  { bufferView: view(f32(spinTimes)), componentType: 5126, count: 4, type: 'SCALAR', min: [0], max: [3] },
  { bufferView: view(f32(spinRotations)), componentType: 5126, count: 4, type: 'VEC4' },
  { bufferView: view(f32(bounceTimes)), componentType: 5126, count: 3, type: 'SCALAR', min: [0], max: [1] },
  { bufferView: view(f32(bounceTranslations)), componentType: 5126, count: 3, type: 'VEC3' },
];
const geometryBin = Buffer.concat(parts);

function gltfJson(buffer, imageDef, extraViews = []) {
  return {
    asset: { version: '2.0', generator: 'glb-viewer make-fixtures.mjs' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ name: 'Cube', mesh: 0 }],
    meshes: [{ name: 'Cube', primitives: [{ attributes: { POSITION: 0, NORMAL: 1, TEXCOORD_0: 2 }, indices: 3, material: 0 }] }],
    materials: [{
      name: 'Checker',
      pbrMetallicRoughness: { baseColorFactor: [1, 0.6, 0.3, 1], baseColorTexture: { index: 0 }, metallicFactor: 0.2, roughnessFactor: 0.45 },
    }],
    textures: [{ source: 0, sampler: 0 }],
    samplers: [{ magFilter: 9728, minFilter: 9987 }],
    images: [imageDef],
    animations: [
      { name: 'Spin', channels: [{ sampler: 0, target: { node: 0, path: 'rotation' } }], samplers: [{ input: 4, output: 5 }] },
      { name: 'Bounce', channels: [{ sampler: 0, target: { node: 0, path: 'translation' } }], samplers: [{ input: 6, output: 7 }] },
    ],
    accessors,
    bufferViews: [...views, ...extraViews],
    buffers: [buffer],
  };
}

// glTF + external .bin + external .png
write('cube.bin', geometryBin);
write('cube.png', image);
write('cube.gltf', JSON.stringify(gltfJson({ byteLength: geometryBin.length, uri: 'cube.bin' }, { uri: 'cube.png' }), null, 2));

// GLB: 12-byte header, JSON chunk padded with spaces, BIN chunk padded with zeros.
const imageView = { buffer: 0, byteOffset: geometryBin.length, byteLength: image.length };
const bin = pad4(Buffer.concat([geometryBin, image]));
const json = pad4(Buffer.from(JSON.stringify(gltfJson({ byteLength: geometryBin.length + image.length }, { bufferView: views.length, mimeType: 'image/png' }, [imageView]))), 0x20);
const chunkHeader = (length, type) => {
  const h = Buffer.alloc(8);
  h.writeUInt32LE(length, 0);
  h.writeUInt32LE(type, 4);
  return h;
};
const header = Buffer.alloc(12);
header.writeUInt32LE(0x46546c67, 0); // "glTF"
header.writeUInt32LE(2, 4);
header.writeUInt32LE(12 + 8 + json.length + 8 + bin.length, 8);
const glb = Buffer.concat([header, chunkHeader(json.length, 0x4e4f534a), json, chunkHeader(bin.length, 0x004e4942), bin]);
write('cube.glb', glb);

// Self-check: header length, chunk alignment, and every bufferView inside the BIN chunk.
assert.equal(glb.readUInt32LE(8), glb.length);
assert.equal(json.length % 4, 0);
assert.equal(bin.length % 4, 0);
const parsed = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString());
for (const v of parsed.bufferViews) assert.ok(v.byteOffset % 4 === 0 && v.byteOffset + v.byteLength <= parsed.buffers[0].byteLength);
assert.ok(parsed.buffers[0].byteLength <= bin.length);

// OBJ (1-based indices, UV origin bottom-left) and binary STL from the same faces.
const obj = ['# cube, generated by make-fixtures.mjs', 'mtllib cube.mtl', 'o Cube'];
for (let i = 0; i < 24; i++) obj.push(`v ${positions.slice(i * 3, i * 3 + 3).join(' ')}`);
for (let i = 0; i < 24; i++) obj.push(`vt ${uvs[i * 2]} ${1 - uvs[i * 2 + 1]}`);
for (const [n] of FACES) obj.push(`vn ${n.join(' ')}`);
obj.push('usemtl Checker');
for (let f = 0; f < 6; f++) obj.push('f ' + [1, 2, 3, 4].map((k) => `${f * 4 + k}/${f * 4 + k}/${f + 1}`).join(' '));
write('cube.obj', obj.join('\n') + '\n');
write('cube.mtl', ['# cube material, generated by make-fixtures.mjs', 'newmtl Checker', 'Kd 1 0.6 0.3', 'map_Kd cube.png', ''].join('\n'));

const stl = Buffer.alloc(84 + 12 * 50);
stl.write('cube, generated by make-fixtures.mjs', 0, 'ascii');
stl.writeUInt32LE(12, 80);
for (let t = 0; t < 12; t++) {
  const o = 84 + t * 50;
  const values = [...FACES[Math.floor(t / 2)][0], ...indices.slice(t * 3, t * 3 + 3).flatMap((i) => positions.slice(i * 3, i * 3 + 3))];
  values.forEach((x, i) => stl.writeFloatLE(x, o + i * 4));
}
write('cube.stl', stl);

console.log(`fixtures written: cube.glb (${glb.length} B), cube.gltf + cube.bin + cube.png, cube.obj + cube.mtl, cube.stl`);
