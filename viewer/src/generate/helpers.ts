// Pure math for the Image to 3D pipeline (docs/image-to-3d.md). No DOM, no ORT, no TS-only syntax:
// `npm test` runs it in Node with type stripping.

export const PLANE = 64; // triplane resolution
export const CH = 40; // channels per plane
export const THRESHOLD = 25; // density isosurface
export const INPUT = 512; // encoder input size
export const FOREGROUND_RATIO = 0.85;

/** Grid index -> coordinate in [-1, 1), the mapping MarchingCubes uses for its field. */
export const coordinate = (i: number, size: number) => (i - size / 2) / (size / 2);

// ---- Image preprocessing ----

export function hasTransparency(rgba: Uint8ClampedArray): boolean {
  for (let i = 3; i < rgba.length; i += 4) if (rgba[i] < 250) return true;
  return false;
}

/** Bounding box of pixels with alpha > 127, inclusive, or null if there are none. */
export function alphaBBox(rgba: Uint8ClampedArray, w: number, h: number) {
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (rgba[(y * w + x) * 4 + 3] > 127) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
  return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

/** Destination rect [x, y, w, h] that centres a w×h box in a size² frame, longest side = ratio·size. */
export function fitRect(w: number, h: number, size = INPUT, ratio = FOREGROUND_RATIO) {
  const s = (size * ratio) / Math.max(w, h);
  return [(size - w * s) / 2, (size - h * s) / 2, w * s, h * s] as const;
}

/** RGBA bytes (size²) -> RGB 0..1, NCHW. */
export function toNCHW(rgba: Uint8ClampedArray, size: number): Float32Array {
  const n = size * size, out = new Float32Array(3 * n);
  for (let i = 0; i < n; i++) {
    out[i] = rgba[i * 4] / 255;
    out[i + n] = rgba[i * 4 + 1] / 255;
    out[i + 2 * n] = rgba[i * 4 + 2] / 255;
  }
  return out;
}

/** IS-Net input, as rembg does it: RGB / image max, minus mean 0.5, std 1. */
export function isnetInput(rgba: Uint8ClampedArray, size: number): Float32Array {
  let max = 1e-6;
  for (let i = 0; i < rgba.length; i += 4) max = Math.max(max, rgba[i], rgba[i + 1], rgba[i + 2]);
  const out = toNCHW(rgba, size), scale = 255 / max;
  for (let i = 0; i < out.length; i++) out[i] = out[i] * scale - 0.5;
  return out;
}

/** Min-max normalise in place to 0..1. */
export function normalize(mask: Float32Array): Float32Array {
  let lo = Infinity, hi = -Infinity;
  for (const v of mask) {
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  const range = hi - lo || 1;
  for (let i = 0; i < mask.length; i++) mask[i] = (mask[i] - lo) / range;
  return mask;
}

// ---- Triplane sampling ----

/** [3][ch][size][size] (encoder output) -> [3][size][size][ch], so one bilinear tap reads ch contiguous floats. */
export function relayout(src: ArrayLike<number>, ch = CH, size = PLANE): Float32Array {
  const dst = new Float32Array(src.length), area = size * size;
  for (let p = 0; p < 3; p++)
    for (let c = 0; c < ch; c++)
      for (let yx = 0; yx < area; yx++) dst[(p * area + yx) * ch + c] = src[(p * ch + c) * area + yx];
  return dst;
}

/** torch grid_sample(bilinear, align_corners=False, padding zeros) of plane p at (u, v) into out[off..off+ch). */
export function sampleInto(T: Float32Array, size: number, ch: number, p: number, u: number, v: number, out: Float32Array, off: number) {
  out.fill(0, off, off + ch);
  const ix = ((u + 1) * size - 1) / 2, iy = ((v + 1) * size - 1) / 2;
  const xa = Math.floor(ix), ya = Math.floor(iy), fx = ix - xa, fy = iy - ya;
  for (let dy = 0; dy < 2; dy++)
    for (let dx = 0; dx < 2; dx++) {
      const xx = xa + dx, yy = ya + dy;
      if (xx < 0 || yy < 0 || xx >= size || yy >= size) continue;
      const w = (dx ? fx : 1 - fx) * (dy ? fy : 1 - fy), base = ((p * size + yy) * size + xx) * ch;
      for (let c = 0; c < ch; c++) out[off + c] += w * T[base + c];
    }
}

/** Decoder input for n points (xyz triples): planes (x,y), (x,z), (y,z) concatenated, 3·ch features each. */
export function features(T: Float32Array, pts: ArrayLike<number>, n: number, out: Float32Array, ch = CH, size = PLANE) {
  for (let k = 0; k < n; k++) {
    const x = pts[k * 3], y = pts[k * 3 + 1], z = pts[k * 3 + 2], o = k * 3 * ch;
    sampleInto(T, size, ch, 0, x, y, out, o);
    sampleInto(T, size, ch, 1, x, z, out, o + ch);
    sampleInto(T, size, ch, 2, y, z, out, o + 2 * ch);
  }
}

/** Coordinates of grid points indices[start..start+n) (index = x + y·S + z·S²) into pts. */
export function gridPoints(indices: Uint32Array, start: number, n: number, size: number, pts: Float32Array) {
  for (let k = 0; k < n; k++) {
    const i = indices[start + k];
    pts[k * 3] = coordinate(i % size, size);
    pts[k * 3 + 1] = coordinate(Math.floor(i / size) % size, size);
    pts[k * 3 + 2] = coordinate(Math.floor(i / (size * size)), size);
  }
}

// ---- Coarse-to-fine ----

/**
 * Cells of a C³ coarse grid ((C-1)³ cells, index cx + cy·(C-1) + cz·(C-1)²) whose corner values come within
 * `margin` of the threshold, dilated by `dilate` cells so thin parts and fine detail at cell borders are not lost.
 */
export function activeCells(coarse: Float32Array, C: number, threshold = THRESHOLD, margin = 15, dilate = 1): Uint8Array {
  const M = C - 1, near = new Uint8Array(M * M * M);
  for (let z = 0; z < M; z++)
    for (let y = 0; y < M; y++)
      for (let x = 0; x < M; x++) {
        let lo = Infinity, hi = -Infinity;
        for (let d = 0; d < 8; d++) {
          const v = coarse[x + (d & 1) + (y + ((d >> 1) & 1)) * C + (z + (d >> 2)) * C * C];
          if (v < lo) lo = v;
          if (v > hi) hi = v;
        }
        if (hi >= threshold - margin && lo <= threshold + margin) near[x + y * M + z * M * M] = 1;
      }
  const active = new Uint8Array(near.length);
  for (let z = 0; z < M; z++)
    for (let y = 0; y < M; y++)
      for (let x = 0; x < M; x++) {
        if (!near[x + y * M + z * M * M]) continue;
        for (let k = Math.max(z - dilate, 0); k <= Math.min(z + dilate, M - 1); k++)
          for (let j = Math.max(y - dilate, 0); j <= Math.min(y + dilate, M - 1); j++)
            for (let i = Math.max(x - dilate, 0); i <= Math.min(x + dilate, M - 1); i++) active[i + j * M + k * M * M] = 1;
      }
  return active;
}

/**
 * Fine S³ grid (S a multiple of C). Points in inactive cells get the trilinear coarse value written to `field`
 * (all 8 corners are on one side of the threshold, so the blend is too). Returns the indices still to evaluate.
 */
export function refine(coarse: Float32Array, C: number, active: Uint8Array, S: number, field: Float32Array): Uint32Array {
  const f = S / C, M = C - 1;
  // Fine point x sits at coarse position x/f. Points past the last coarse node use the last cell.
  const cell = new Int32Array(S), t = new Float32Array(S);
  for (let x = 0; x < S; x++) {
    cell[x] = Math.min(Math.floor(x / f), M - 1);
    t[x] = Math.min(x / f - cell[x], 1);
  }
  const todo = new Uint32Array(S * S * S);
  let n = 0;
  for (let z = 0; z < S; z++)
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++) {
        const i = x + y * S + z * S * S, cx = cell[x], cy = cell[y], cz = cell[z];
        if (active[cx + cy * M + cz * M * M]) {
          todo[n++] = i;
          continue;
        }
        const tx = t[x], ty = t[y], tz = t[z], b = cx + cy * C + cz * C * C;
        const c00 = coarse[b] * (1 - tx) + coarse[b + 1] * tx;
        const c10 = coarse[b + C] * (1 - tx) + coarse[b + C + 1] * tx;
        const c01 = coarse[b + C * C] * (1 - tx) + coarse[b + C * C + 1] * tx;
        const c11 = coarse[b + C * C + C] * (1 - tx) + coarse[b + C * C + C + 1] * tx;
        field[i] = (c00 * (1 - ty) + c10 * ty) * (1 - tz) + (c01 * (1 - ty) + c11 * ty) * tz;
      }
  return todo.slice(0, n);
}

/**
 * Texture atlas for baking: triangles go in pairs into square cells of a size×size texture.
 * One cell per pair keeps the code trivial (no unwrapping library); the cost is a texture made of tiny patches.
 */
export function atlasLayout(triangles: number, minCell = 8, maxSize = 2048, gutter = 1, gap = 2) {
  const n = Math.ceil(Math.sqrt(Math.ceil(triangles / 2)));
  let size = 256;
  while (size < n * minCell && size < maxSize) size *= 2;
  const cell = Math.floor(size / n);
  if (cell - 2 * gutter - gap < 1) throw new Error(`Too many triangles (${triangles}) to bake into a ${size}² texture.`);
  return { size, n, cell, gutter, gap };
}
export type Atlas = ReturnType<typeof atlasLayout>;

/**
 * Cell-local corners of triangle A (even) or B (odd), in pixels. They are right triangles on either side of the
 * cell diagonal, `gutter` from the cell border and `gap` from the diagonal, so bilinear filtering of a triangle's
 * texels never reaches its neighbour's (texels between them get the nearest colour of their own triangle).
 */
export function cellCorners(second: boolean, { cell: c, gutter: g, gap: h }: Atlas): number[] {
  return second ? [c - g, c - g, g + h, c - g, c - g, g + h] : [g, g, c - g - h, g, g, c - g - h];
}

/** Barycentric weights of the cell-local point (x, y) for its triangle, clamped onto the triangle. */
export function cellWeights(x: number, y: number, second: boolean, { cell: c, gutter: g, gap: h }: Atlas): [number, number, number] {
  const leg = c - 2 * g - h;
  let w1 = Math.max(0, (second ? c - g - x : x - g) / leg), w2 = Math.max(0, (second ? c - g - y : y - g) / leg);
  const s = w1 + w2;
  if (s > 1) (w1 /= s), (w2 /= s);
  return [1 - w1 - w2, w1, w2];
}

/** Which triangle of its cell a texel (cell-local column x, row y) belongs to. */
export const isSecond = (x: number, y: number, cell: number) => x + y + 1 >= cell;
