import { test } from 'node:test';
import assert from 'node:assert/strict';
import { activeCells, atlasLayout, cellCorners, cellWeights, coordinate, fitRect, gridPoints, isSecond, refine, relayout, sampleInto, THRESHOLD } from './helpers.ts';

test('grid_sample: bilinear, align_corners=false, zero padding', () => {
  // One 2×2 plane, one channel: row 0 = [1, 2], row 1 = [3, 4].
  const T = new Float32Array([1, 2, 3, 4]), out = new Float32Array(1);
  const at = (u: number, v: number) => (sampleInto(T, 2, 1, 0, u, v, out, 0), out[0]);
  assert.equal(at(0, 0), 2.5); // centre of the plane: mean of the four texels
  assert.equal(at(-0.5, -0.5), 1); // texel centre (0,0)
  assert.equal(at(0.5, -0.5), 2); // texel centre (1,0): u is the column
  assert.equal(at(-0.5, 0.5), 3);
  assert.equal(at(-1, -1), 0.25); // corner: 3 of 4 taps fall outside and read 0
  assert.equal(at(1, 1), 1); // 0.25 · 4
  assert.equal(at(-0.5, 0), 2); // between rows: (1 + 3) / 2
});

test('relayout maps [p][c][y][x] to [p][y][x][c]', () => {
  const ch = 2, size = 2, src = new Float32Array(3 * ch * size * size);
  for (let p = 0; p < 3; p++) for (let c = 0; c < ch; c++) for (let yx = 0; yx < 4; yx++) src[(p * ch + c) * 4 + yx] = p * 100 + c * 10 + yx;
  const dst = relayout(src, ch, size);
  for (let p = 0; p < 3; p++) for (let yx = 0; yx < 4; yx++) for (let c = 0; c < ch; c++) assert.equal(dst[(p * 4 + yx) * ch + c], p * 100 + c * 10 + yx);
});

test('gridPoints uses the MarchingCubes field layout', () => {
  const pts = new Float32Array(3);
  gridPoints(new Uint32Array([1 + 2 * 4 + 3 * 16]), 0, 1, 4, pts);
  assert.deepEqual([...pts], [coordinate(1, 4), coordinate(2, 4), coordinate(3, 4)]);
  assert.deepEqual([coordinate(0, 4), coordinate(2, 4)], [-1, 0]);
});

test('fitRect centres the subject at 85% of the frame', () => {
  fitRect(200, 100, 512).forEach((v, i) => assert.ok(Math.abs(v - [38.4, 147.2, 435.2, 217.6][i]) < 1e-9));
});

test('coarse-to-fine keeps every crossing cell and gives the same inside/outside as the full grid', () => {
  // Two blobs, one small, so some detail is only a few coarse cells wide.
  const density = (x: number, y: number, z: number) =>
    80 * Math.exp(-((x + 0.3) ** 2 + y ** 2 + z ** 2) / 0.12) + 60 * Math.exp(-((x - 0.45) ** 2 + (y - 0.2) ** 2 + z ** 2) / 0.008);
  const grid = (S: number) => {
    const f = new Float32Array(S ** 3);
    for (let i = 0; i < f.length; i++) f[i] = density(coordinate(i % S, S), coordinate(Math.floor(i / S) % S, S), coordinate(Math.floor(i / S / S), S));
    return f;
  };
  const C = 16, S = 64, coarse = grid(C), full = grid(S), M = C - 1;
  const active = activeCells(coarse, C);
  let crossing = 0;
  for (let z = 0; z < M; z++) for (let y = 0; y < M; y++) for (let x = 0; x < M; x++) {
    const v = [0, 1, 2, 3, 4, 5, 6, 7].map((d) => coarse[x + (d & 1) + (y + ((d >> 1) & 1)) * C + (z + (d >> 2)) * C * C]);
    if (Math.min(...v) < THRESHOLD && Math.max(...v) >= THRESHOLD) {
      crossing++;
      assert.equal(active[x + y * M + z * M * M], 1, `cell ${x},${y},${z} crosses but is inactive`);
    }
  }
  assert.ok(crossing > 0);

  const field = new Float32Array(S ** 3), todo = refine(coarse, C, active, S, field);
  for (const i of todo) field[i] = full[i];
  assert.ok(todo.length < field.length / 2, `evaluated ${todo.length} of ${field.length}`);
  for (let i = 0; i < field.length; i++) assert.equal(field[i] >= THRESHOLD, full[i] >= THRESHOLD, `point ${i}`);
});

test('atlas: every triangle gets a cell inside the texture, cells grow with fewer triangles', () => {
  for (const tris of [1, 2, 3, 20_000, 108_480, 200_000]) {
    const a = atlasLayout(tris);
    assert.ok(a.n * a.n * 2 >= tris, `${tris}: enough cells`);
    assert.ok(a.n * a.cell <= a.size, `${tris}: cells fit`);
    assert.ok(a.cell - 2 * a.gutter - a.gap >= 1);
  }
  assert.equal(atlasLayout(108_480).size, 2048);
  assert.ok(atlasLayout(20_000).size <= 1024);
});

test('atlas: weights reproduce the corners and stay on the triangle', () => {
  const a = atlasLayout(100_000);
  for (const second of [false, true]) {
    const k = cellCorners(second, a);
    for (let i = 0; i < 3; i++) {
      const w = cellWeights(k[i * 2], k[i * 2 + 1], second, a);
      assert.deepEqual(w.map((x) => Math.round(x * 1e6) / 1e6), [0, 1, 2].map((j) => (j === i ? 1 : 0)));
    }
  }
  for (let y = 0; y < a.cell; y++)
    for (let x = 0; x < a.cell; x++) {
      const w = cellWeights(x + 0.5, y + 0.5, isSecond(x, y, a.cell), a);
      assert.ok(w.every((v) => v >= -1e-9 && v <= 1 + 1e-9));
      assert.ok(Math.abs(w[0] + w[1] + w[2] - 1) < 1e-9);
    }
});

test('atlas: the two triangles of a cell do not overlap', () => {
  const a = atlasLayout(50_000), A = cellCorners(false, a), B = cellCorners(true, a);
  const sums = (k: number[]) => [k[0] + k[1], k[2] + k[3], k[4] + k[5]];
  // A's hypotenuse and B's are 2·gap apart along x + y, and the texel split (isSecond) lies between them.
  assert.equal(Math.min(...sums(B)) - Math.max(...sums(A)), 2 * a.gap);
  assert.ok(Math.max(...sums(A)) <= a.cell - a.gap && Math.min(...sums(B)) >= a.cell + a.gap);
});
