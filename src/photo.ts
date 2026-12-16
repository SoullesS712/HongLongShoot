import { distance, hexToLab, mainColors, rgbToLab, type Lab, type Rgb } from './color';
import { readOutline } from './outline';
import type { GarmentPhoto } from './types';

export interface ReadPhoto {
  photo: GarmentPhoto;
  color: string;
  accent: string;
}

const MAX_SIDE = 800;

/** Marks background pixels: everything reachable from the border that looks like the border. */
export function findBackground(data: Uint8ClampedArray, width: number, height: number): Uint8Array {
  const total = width * height;
  const labs = new Float32Array(total * 3);
  for (let i = 0; i < total; i++) {
    const lab = rgbToLab([data[i * 4] / 255, data[i * 4 + 1] / 255, data[i * 4 + 2] / 255]);
    labs.set(lab, i * 3);
  }
  const labAt = (i: number): Lab => [labs[i * 3], labs[i * 3 + 1], labs[i * 3 + 2]];
  const clear = (i: number) => data[i * 4 + 3] < 40;

  const border: number[] = [];
  for (let x = 0; x < width; x++) border.push(x, (height - 1) * width + x);
  for (let y = 0; y < height; y++) border.push(y * width, y * width + width - 1);

  const samples = border
    .filter((i, index) => index % 4 === 0 && !clear(i))
    .map((i) => [data[i * 4] / 255, data[i * 4 + 1] / 255, data[i * 4 + 2] / 255] as Rgb);
  const backs = mainColors(samples, 2)
    .filter((group) => group.share > 0.2)
    .map((group) => hexToLab(group.hex));
  const toBack = (lab: Lab) => Math.min(Infinity, ...backs.map((back) => distance(back, lab)));

  const mask = new Uint8Array(total);
  const queue: number[] = [];
  const push = (i: number) => {
    mask[i] = 1;
    queue.push(i);
  };
  for (const i of border) if (!mask[i] && (clear(i) || toBack(labAt(i)) < 20)) push(i);
  while (queue.length > 0) {
    const i = queue.pop() as number;
    const here = labAt(i);
    const x = i % width;
    const next = [x > 0 ? i - 1 : -1, x < width - 1 ? i + 1 : -1, i - width, i + width];
    for (const j of next) {
      if (j < 0 || j >= total || mask[j]) continue;
      if (clear(j)) {
        push(j);
        continue;
      }
      const lab = labAt(j);
      const gap = toBack(lab);
      // The second test follows soft shadows on the background without climbing onto the cloth.
      if (gap < 11 || (gap < 24 && distance(here, lab) < 2.2)) push(j);
    }
  }
  return mask;
}

/** True where at least one (any) or every (all) cell within the radius is set, along one direction. */
function sweep(
  cells: Uint8Array,
  width: number,
  height: number,
  radius: number,
  across: boolean,
  every: boolean,
): Uint8Array {
  const result = new Uint8Array(cells.length);
  const lines = across ? height : width;
  const length = across ? width : height;
  const index = (line: number, at: number) => (across ? line * width + at : at * width + line);
  const sums = new Uint32Array(length + 1);
  for (let line = 0; line < lines; line++) {
    for (let at = 0; at < length; at++) sums[at + 1] = sums[at] + cells[index(line, at)];
    for (let at = 0; at < length; at++) {
      const from = Math.max(0, at - radius);
      const to = Math.min(length, at + radius + 1);
      const count = sums[to] - sums[from];
      result[index(line, at)] = (every ? count === to - from : count > 0) ? 1 : 0;
    }
  }
  return result;
}

/** Gives narrow cuts back to the garment: light stripes on a light background let the flood run through them. */
export function closeGaps(mask: Uint8Array, width: number, height: number, radius: number): Uint8Array {
  let cloth: Uint8Array = mask.map((cell) => 1 - cell);
  for (const every of [false, true]) {
    for (const across of [true, false]) cloth = sweep(cloth, width, height, radius, across, every);
  }
  return cloth.map((cell) => 1 - cell);
}

interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
  filled: number;
}

/** Box around the garment. Rows and columns with only a few stray pixels are ignored. */
export function boundsOf(mask: Uint8Array, width: number, height: number): Box {
  const rows = new Uint32Array(height);
  const columns = new Uint32Array(width);
  let filled = 0;
  for (let i = 0; i < mask.length; i++) {
    if (mask[i]) continue;
    rows[Math.floor(i / width)] += 1;
    columns[i % width] += 1;
    filled += 1;
  }
  const first = (counts: Uint32Array, least: number) =>
    Math.max(
      0,
      counts.findIndex((count) => count > least),
    );
  const last = (counts: Uint32Array, least: number) =>
    counts.length -
    1 -
    Math.max(
      0,
      [...counts].reverse().findIndex((count) => count > least),
    );
  return {
    left: first(columns, height * 0.012),
    right: last(columns, height * 0.012),
    top: first(rows, width * 0.012),
    bottom: last(rows, width * 0.012),
    filled: filled / mask.length,
  };
}

/** Trunk edges, read below the sleeves where the cloth runs unbroken through the middle. */
export function trunkOf(mask: Uint8Array, width: number, box: Box): { left: number; right: number } {
  const middle = Math.round((box.left + box.right) / 2);
  const lefts: number[] = [];
  const rights: number[] = [];
  const slit = (box.right - box.left) * 0.04;
  /** Walks from the middle to the edge of the cloth. An open front or a zip in the middle is stepped over. */
  const edgeFrom = (y: number, step: 1 | -1): number | undefined => {
    const end = step > 0 ? box.right : box.left;
    let edge: number | undefined;
    for (let x = middle; step * (end - x) >= 0; x += step) {
      if (!mask[y * width + x]) edge = x;
      // Further out, any gap is the space between the body and the arm.
      else if (edge !== undefined && Math.abs(x - edge) > (Math.abs(x - middle) < slit * 3 ? slit : 1)) break;
    }
    return edge;
  };
  for (let row = 0; row < 12; row++) {
    const y = Math.round(box.top + (box.bottom - box.top) * (0.45 + row * 0.04));
    const left = edgeFrom(y, -1);
    const right = edgeFrom(y, 1);
    if (left === undefined || right === undefined) continue;
    lefts.push(left);
    rights.push(right);
  }
  const span = box.right - box.left || 1;
  if (lefts.length < 4) return { left: 0, right: 1 };
  const median = (values: number[]) => values.sort((a, b) => a - b)[Math.floor(values.length / 2)];
  return { left: (median(lefts) - box.left) / span, right: (median(rights) - box.left) / span };
}

/** Opens a picture the way it is meant to be seen, at the size the app works with. */
export async function openFile(file: Blob): Promise<HTMLCanvasElement> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('canvas unavailable');
  context.imageSmoothingQuality = 'high';
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas;
}

const pixelsOf = (canvas: HTMLCanvasElement) =>
  (canvas.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D).getImageData(
    0,
    0,
    canvas.width,
    canvas.height,
  );

/** Background mask without the model: works for one garment on a plain surface. */
export function plainMask(canvas: HTMLCanvasElement): Uint8Array | undefined {
  const { width, height } = canvas;
  const gap = Math.round(Math.min(width, height) * 0.024);
  const mask = closeGaps(findBackground(pixelsOf(canvas).data, width, height), width, height, gap);
  const { filled } = boundsOf(mask, width, height);
  return filled > 0.05 && filled < 0.97 ? mask : undefined;
}

/** Background mask at the picture's own size, from the model's small grid of scores. */
export function maskOf(values: Float32Array, side: number, width: number, height: number): Uint8Array {
  const mask = new Uint8Array(width * height);
  const step = side / Math.max(width, height);
  const along = (at: number) => {
    const spot = Math.min(side - 1, Math.max(0, (at + 0.5) * step - 0.5));
    const low = Math.floor(spot);
    return [low, Math.min(side - 1, low + 1), spot - low];
  };
  for (let y = 0; y < height; y++) {
    const [top, bottom, down] = along(y);
    for (let x = 0; x < width; x++) {
      const [left, right, over] = along(x);
      const upper = values[top * side + left] * (1 - over) + values[top * side + right] * over;
      const lower = values[bottom * side + left] * (1 - over) + values[bottom * side + right] * over;
      mask[y * width + x] = upper * (1 - down) + lower * down > 0 ? 0 : 1;
    }
  }
  return mask;
}

/** Drops loose crumbs and closes pinholes. Anything the user touched stays. */
export function tidy(mask: Uint8Array, width: number, touched: number[]): Uint8Array {
  const parts = new Int32Array(mask.length).fill(-1);
  const sizes: number[] = [];
  const cloth: boolean[] = [];
  const edge: boolean[] = [];
  const queue: number[] = [];
  for (let start = 0; start < mask.length; start++) {
    if (parts[start] >= 0) continue;
    const part = sizes.length;
    sizes.push(0);
    cloth.push(!mask[start]);
    edge.push(false);
    parts[start] = part;
    queue.push(start);
    while (queue.length > 0) {
      const i = queue.pop() as number;
      const x = i % width;
      sizes[part] += 1;
      if (x === 0 || x === width - 1 || i < width || i >= mask.length - width) edge[part] = true;
      for (const j of [x > 0 ? i - 1 : -1, x < width - 1 ? i + 1 : -1, i - width, i + width]) {
        if (j < 0 || j >= mask.length || parts[j] >= 0 || mask[j] !== mask[start]) continue;
        parts[j] = part;
        queue.push(j);
      }
    }
  }
  const held = new Set(touched.map((i) => parts[i]));
  const largest = Math.max(0, ...sizes.filter((_, part) => cloth[part]));
  return mask.map((cell, i) => {
    const part = parts[i];
    if (held.has(part)) return cell;
    if (cell) return !edge[part] && sizes[part] < mask.length * 0.0004 ? 0 : 1;
    return sizes[part] < largest * 0.06 ? 1 : 0;
  });
}

/** Cuts the garment out of its picture and reads its colours. */
export function cutGarment(picture: HTMLCanvasElement, mask: Uint8Array): ReadPhoto {
  const { width, height } = picture;
  const box = boundsOf(mask, width, height);
  const image = pixelsOf(picture);
  const pixels: Rgb[] = [];
  const step = Math.max(1, Math.floor((width * height * box.filled) / 9000));
  let seen = 0;
  for (let i = 0; i < mask.length; i++) {
    if (mask[i]) image.data[i * 4 + 3] = 0;
    else if (seen++ % step === 0)
      pixels.push([image.data[i * 4] / 255, image.data[i * 4 + 1] / 255, image.data[i * 4 + 2] / 255]);
  }
  const canvas = document.createElement('canvas');
  canvas.width = box.right - box.left + 1;
  canvas.height = box.bottom - box.top + 1;
  canvas.getContext('2d')?.putImageData(image, -box.left, -box.top);
  const colors = mainColors(pixels);
  const trunk = trunkOf(mask, width, box);
  const cropped = new Uint8Array(canvas.width * canvas.height);
  for (let y = 0; y < canvas.height; y++) {
    const from = (box.top + y) * width + box.left;
    cropped.set(mask.subarray(from, from + canvas.width), y * canvas.width);
  }
  const outline = readOutline(cropped, canvas.width, canvas.height, trunk);
  return {
    photo: { src: canvas.toDataURL('image/webp', 0.88), ...trunk, outline },
    color: colors[0]?.hex ?? '#c3c6c8',
    accent: colors[1]?.hex ?? '#f6f6f3',
  };
}
