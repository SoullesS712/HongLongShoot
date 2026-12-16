import { distance, rgbToLab, type Lab } from '../color';
import { readOutline } from '../outline';
import type { GarmentPhoto, PhotoOutline } from '../types';

/** A garment photo prepared for the figure. */
export interface PhotoCloth {
  /** The photo with hands, straps and hair in front of the cloth painted over. Has no transparent parts. */
  front: ImageData;
  /** Where the cloth ends in the photo. */
  outline: PhotoOutline;
  /** Creases and knit of plain cloth in cm, read from the light and shade in the photo. */
  relief?: Float32Array;
  /** A piece of plain cloth from the photo that repeats without a seam, for the sleeves, collar and back. */
  swatch: HTMLCanvasElement;
  /** Size of the swatch, as a share of the photo's width and height. */
  share: { width: number; height: number };
}

function loadImage(src: string): Promise<HTMLImageElement> {
  // Not image.decode(): that one waits for as long as the tab is in the background.
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('The garment photo could not be read'));
    image.src = src;
  });
}

function canvasOf(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const pen = canvas.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
  return { canvas, pen };
}

/** The outermost cloth is mixed with whatever was behind it, so it is treated as a hole. */
export function trimEdge(data: Uint8ClampedArray, width: number, height: number, depth: number) {
  let solid = Uint8Array.from({ length: width * height }, (_, i) => (data[i * 4 + 3] > 200 ? 1 : 0));
  for (let pass = 0; pass < depth; pass++) {
    solid = solid.map((cell, i) => {
      const x = i % width;
      const inside = x > 0 && x < width - 1 && i >= width && i < solid.length - width;
      return cell && inside && solid[i - 1] && solid[i + 1] && solid[i - width] && solid[i + width] ? 1 : 0;
    });
  }
  solid.forEach((cell, i) => {
    if (!cell) data[i * 4 + 3] = 0;
  });
}

/** Garments are nearly symmetric, so what a hand hides on one side is often visible on the other. */
export function borrow(data: Uint8ClampedArray, width: number, height: number, middle: number) {
  const solid = new Uint8Array(width * height);
  for (let i = 0; i < solid.length; i++) solid[i] = data[i * 4 + 3] > 200 ? 1 : 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const other = Math.round(2 * middle - x);
      const from = y * width + other;
      const to = y * width + x;
      if (solid[to] || other < 0 || other >= width || !solid[from]) continue;
      data.copyWithin(to * 4, from * 4, from * 4 + 3);
      data[to * 4 + 3] = 255;
    }
  }
}

/** Spreads the nearest cloth colour into every hole that is left. */
export function spread(data: Uint8ClampedArray, width: number, height: number) {
  interface Level {
    width: number;
    height: number;
    /** Colour times weight, and weight. */
    sums: Float32Array;
  }
  const first: Level = { width, height, sums: new Float32Array(width * height * 4) };
  for (let i = 0; i < width * height; i++) {
    const solid = data[i * 4 + 3] > 200 ? 1 : 0;
    for (let c = 0; c < 3; c++) first.sums[i * 4 + c] = data[i * 4 + c] * solid;
    first.sums[i * 4 + 3] = solid;
  }
  const levels = [first];
  while (levels[levels.length - 1].width > 1 || levels[levels.length - 1].height > 1) {
    const from = levels[levels.length - 1];
    const next: Level = { width: (from.width + 1) >> 1, height: (from.height + 1) >> 1, sums: new Float32Array(0) };
    next.sums = new Float32Array(next.width * next.height * 4);
    for (let y = 0; y < from.height; y++) {
      for (let x = 0; x < from.width; x++) {
        const to = ((y >> 1) * next.width + (x >> 1)) * 4;
        for (let c = 0; c < 4; c++) next.sums[to + c] += from.sums[(y * from.width + x) * 4 + c];
      }
    }
    levels.push(next);
  }
  for (let depth = levels.length - 2; depth >= 0; depth--) {
    const [fine, coarse] = [levels[depth], levels[depth + 1]];
    for (let y = 0; y < fine.height; y++) {
      for (let x = 0; x < fine.width; x++) {
        const to = (y * fine.width + x) * 4;
        if (fine.sums[to + 3] > 0) continue;
        // Blend of the four nearest coarse cells, so the fill has no visible blocks.
        const sideways = x % 2 === 0 ? -1 : 1;
        const along = y % 2 === 0 ? -1 : 1;
        for (const [dx, dy, weight] of [
          [0, 0, 0.5625],
          [sideways, 0, 0.1875],
          [0, along, 0.1875],
          [sideways, along, 0.0625],
        ]) {
          const cx = Math.min(coarse.width - 1, Math.max(0, (x >> 1) + dx));
          const cy = Math.min(coarse.height - 1, Math.max(0, (y >> 1) + dy));
          const from = (cy * coarse.width + cx) * 4;
          const total = coarse.sums[from + 3] || 1;
          for (let c = 0; c < 3; c++) fine.sums[to + c] += (coarse.sums[from + c] / total) * weight;
        }
        fine.sums[to + 3] = 1;
      }
    }
  }
  for (let i = 0; i < width * height; i++) {
    if (data[i * 4 + 3] > 200) continue;
    for (let c = 0; c < 3; c++) data[i * 4 + c] = first.sums[i * 4 + c];
    data[i * 4 + 3] = 255;
  }
}

const PATCH = { width: 0.34, height: 0.42 };

/** Brightness of the cloth at a place in the photo, or nothing where there is no cloth. */
export type Look = (x: number, y: number) => number | undefined;

/** A place with plenty of cloth in view and nothing special on it, such as a bow, a print or a drawstring. */
export function patchOf(look: Look, { left: from, right: to }: Pick<GarmentPhoto, 'left' | 'right'>) {
  const span = to - from;
  const CELLS = 4;
  const STEPS = 6;
  let best = { left: from + span * 0.58, top: 0.4, score: -Infinity };
  for (const start of [0.58, 0.08, 0.64, 0.02]) {
    for (const top of [0.4, 0.5, 0.3, 0.56, 0.22]) {
      const left = from + span * start;
      const means: number[] = [];
      let seen = 0;
      for (let cell = 0; cell < CELLS * CELLS; cell++) {
        let [sum, count] = [0, 0];
        for (let i = 0; i < STEPS * STEPS; i++) {
          const across = ((cell % CELLS) + ((i % STEPS) + 0.5) / STEPS) / CELLS;
          const down = (Math.floor(cell / CELLS) + (Math.floor(i / STEPS) + 0.5) / STEPS) / CELLS;
          const value = look(left + span * PATCH.width * across, top + PATCH.height * down);
          if (value === undefined) continue;
          sum += value;
          count += 1;
        }
        seen += count;
        if (count > 0) means.push(sum / count);
      }
      const middle = means.reduce((total, value) => total + value, 0) / Math.max(1, means.length);
      const uneven = Math.sqrt(
        means.reduce((total, value) => total + (value - middle) ** 2, 0) / Math.max(1, means.length),
      );
      const score = (seen / (CELLS * CELLS * STEPS * STEPS)) * 3 - uneven / 40;
      if (score > best.score) best = { left, top, score };
    }
  }
  return best;
}

/** Takes the light and shade out of a patch and leaves its pattern. */
function flatten(data: Uint8ClampedArray, width: number, height: number) {
  const cells = 3;
  const sums = new Float32Array(cells * cells * 4);
  const mean = [0, 0, 0];
  for (let y = 0; y < height; y++) {
    const row = Math.min(cells - 1, Math.floor((y / height) * cells));
    for (let x = 0; x < width; x++) {
      const cell = (row * cells + Math.min(cells - 1, Math.floor((x / width) * cells))) * 4;
      const i = (y * width + x) * 4;
      for (let c = 0; c < 3; c++) {
        sums[cell + c] += data[i + c];
        mean[c] += data[i + c] / (width * height);
      }
      sums[cell + 3] += 1;
    }
  }
  const level = (at: number, size: number) => {
    const spot = Math.min(cells - 1, Math.max(0, ((at + 0.5) / size) * cells - 0.5));
    const low = Math.min(cells - 2, Math.floor(spot));
    return [low, spot - low] as const;
  };
  const brightness = (cell: number) => {
    const from = cell * 4;
    return (sums[from] + sums[from + 1] + sums[from + 2]) / (3 * sums[from + 3]);
  };
  const middle = Math.max(1, (mean[0] + mean[1] + mean[2]) / 3);
  for (let y = 0; y < height; y++) {
    const [row, down] = level(y, height);
    for (let x = 0; x < width; x++) {
      const [column, over] = level(x, width);
      const cell = row * cells + column;
      const here =
        (brightness(cell) * (1 - over) + brightness(cell + 1) * over) * (1 - down) +
        (brightness(cell + cells) * (1 - over) + brightness(cell + cells + 1) * over) * down;
      const gain = Math.min(1.6, Math.max(0.6, middle / Math.max(1, here)));
      const i = (y * width + x) * 4;
      for (let c = 0; c < 3; c++) data[i + c] *= gain;
    }
  }
}

const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;

/** Average brightness around every pixel, over an area larger than creases. Only looks at real cloth. */
function ambient(light: Float32Array, solid: Uint8Array, width: number, height: number, size: number) {
  const [columns, rows] = [Math.ceil(width / size) + 1, Math.ceil(height / size) + 1];
  let sums = new Float32Array(columns * rows);
  let counts = new Float32Array(columns * rows);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!solid[y * width + x]) continue;
      const cell = Math.floor(y / size) * columns + Math.floor(x / size);
      sums[cell] += light[y * width + x];
      counts[cell] += 1;
    }
  }
  // Spread until empty cells next to the cloth have a value too.
  for (let turn = 0; turn < 3; turn++) {
    const [a, b] = [new Float32Array(sums.length), new Float32Array(sums.length)];
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < columns; i++) {
        for (const [dx, dy, weight] of [
          [0, 0, 4],
          [1, 0, 1],
          [-1, 0, 1],
          [0, 1, 1],
          [0, -1, 1],
        ]) {
          const [x, y] = [i + dx, j + dy];
          if (x < 0 || y < 0 || x >= columns || y >= rows) continue;
          a[j * columns + i] += sums[y * columns + x] * weight;
          b[j * columns + i] += counts[y * columns + x] * weight;
        }
      }
    }
    [sums, counts] = [a, b];
  }
  const total = sums.reduce((sum, value) => sum + value, 0) / counts.reduce((sum, value) => sum + value, 1);
  const at = (i: number, j: number) => {
    const cell = Math.min(rows - 1, Math.max(0, j)) * columns + Math.min(columns - 1, Math.max(0, i));
    return counts[cell] > 0 ? sums[cell] / counts[cell] : total;
  };
  return (x: number, y: number) => {
    const [u, v] = [x / size - 0.5, y / size - 0.5];
    const [i, j] = [Math.floor(u), Math.floor(v)];
    const [over, down] = [u - i, v - j];
    return (
      (at(i, j) * (1 - over) + at(i + 1, j) * over) * (1 - down) +
      (at(i, j + 1) * (1 - over) + at(i + 1, j + 1) * over) * down
    );
  };
}

/** Share of the cloth that has light and dark close together: high for a print, low for plain cloth with a bow on it. */
function patterned(spots: number[], local: (i: number) => number, width: number, size: number): number {
  const cells = new Map<string, number[]>();
  for (const i of spots) {
    const key = `${Math.floor((i % width) / size)} ${Math.floor(i / width / size)}`;
    cells.set(key, [...(cells.get(key) ?? []), local(i)]);
  }
  const uneven = [...cells.values()]
    .filter((values) => values.length > 8)
    .map((values) => {
      const middle = values.reduce((sum, value) => sum + value, 0) / values.length;
      return Math.sqrt(values.reduce((sum, value) => sum + (value - middle) ** 2, 0) / values.length);
    });
  return uneven.filter((value) => value > 0.16).length / Math.max(1, uneven.length);
}

/**
 * Takes the light of the day the photo was taken out of the cloth, so it can stand in any other light. On plain cloth
 * the creases become relief; on a print only the slow change from light to dark goes.
 */
function delight(
  data: Uint8ClampedArray,
  solid: Uint8Array,
  width: number,
  height: number,
  trunk: number,
): { relief?: Float32Array; other: Uint8Array } {
  /** On plain cloth: whatever is not that cloth, such as a button, a print or a shirt that shows underneath. */
  const other = new Uint8Array(width * height);
  const light = new Float32Array(width * height);
  for (let i = 0; i < light.length; i++) light[i] = 0.3 * data[i * 4] + 0.59 * data[i * 4 + 1] + 0.11 * data[i * 4 + 2];
  const around = ambient(light, solid, width, height, Math.max(6, trunk / 9));
  const labOf = (i: number): Lab => rgbToLab([data[i * 4] / 255, data[i * 4 + 1] / 255, data[i * 4 + 2] / 255]);
  const picked: number[] = [];
  const step = Math.max(1, Math.floor(light.length / 5000));
  for (let i = 0; i < light.length; i += step) if (solid[i]) picked.push(i);
  if (picked.length < 20) return { other };
  const labs = picked.map(labOf);
  const main: Lab = [0, 1, 2].map((k) => median(labs.map((lab) => lab[k]))) as Lab;
  const middle = median(picked.map((i) => light[i]));
  /** Dark cloth is mostly noise, so small differences in it count for less. */
  const FLOOR = 14;
  const local = (i: number) => (light[i] + FLOOR) / (around(i % width, Math.floor(i / width)) + FLOOR);
  const tint = (lab: Lab) => distance([0, lab[1], lab[2]], [0, main[1], main[2]]);
  const alike = picked.filter((_, at) => tint(labs[at]) < 11);
  const plain = alike.length / picked.length > 0.78 && patterned(alike, local, width, trunk / 5) < 0.45;

  const relief = plain ? new Float32Array(light.length) : undefined;
  let level = around;
  if (plain) {
    // A dark bow must not make the cloth around it look as if it lies in the shade.
    const cloth = solid.map((cell, i) => (cell && Math.abs(local(i) - 1) < 0.3 && tint(labOf(i)) < 15 ? 1 : 0));
    level = ambient(light, cloth, width, height, Math.max(6, trunk / 9));
  }
  for (let i = 0; i < light.length; i++) {
    const here = level(i % width, Math.floor(i / width)) + FLOOR;
    const detail = (light[i] + FLOOR) / here;
    let gain = (here / (middle + FLOOR)) ** -0.85;
    if (relief) {
      // Buttons, prints and bows differ in colour or a lot in brightness, and stay as they are.
      const apart = tint(labOf(i));
      const same = Math.exp(-((apart / 11) ** 2)) * Math.exp(-(((detail - 1) / 0.42) ** 4));
      other[i] = apart > 15 || Math.abs(detail - 1) > 0.36 || here < (middle + FLOOR) * 0.45 ? 1 : 0;
      gain *= detail ** (-0.62 * same);
      relief[i] = solid[i] ? (detail - 1) * same : 0;
    }
    gain = Math.min(2, Math.max(0.55, gain));
    for (let c = 0; c < 3; c++) data[i * 4 + c] *= gain;
  }
  return { relief: relief && soften(relief, width, height), other };
}

/** How deep every pixel lies in a hole: 0 on the cloth, 1 from `reach` pixels away from it. */
function insideOf(solid: Uint8Array, width: number, height: number, reach: number): Float32Array {
  const depth = new Float32Array(solid.length);
  const far = reach * 2;
  const step = (i: number, from: number) => Math.min(depth[i], (from < 0 ? far : depth[from]) + 1);
  for (let i = 0; i < depth.length; i++) {
    depth[i] = solid[i] ? 0 : far;
    if (depth[i]) depth[i] = Math.min(step(i, i % width ? i - 1 : -1), step(i, i - width));
  }
  for (let i = width * height - 1; i >= 0; i--) {
    if (!depth[i]) continue;
    depth[i] = Math.min(
      step(i, i % width < width - 1 ? i + 1 : -1),
      step(i, i + width < depth.length ? i + width : -1),
    );
  }
  return depth.map((value) => Math.min(1, value / reach));
}

/** Grain of the picture is not a shape in the cloth. */
function soften(values: Float32Array, width: number, height: number): Float32Array {
  let from = values;
  for (let turn = 0; turn < 2; turn++) {
    const to = new Float32Array(from.length);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = y * width + x;
        const [a, b] = [x > 0 ? i - 1 : i, x < width - 1 ? i + 1 : i];
        const [c, d] = [y > 0 ? i - width : i, y < height - 1 ? i + width : i];
        to[i] = (from[i] * 2 + from[a] + from[b] + from[c] + from[d]) / 6;
      }
    }
    from = to;
  }
  return from;
}

async function prepare(photo: GarmentPhoto): Promise<PhotoCloth> {
  const image = await loadImage(photo.src);
  const { naturalWidth: width, naturalHeight: height } = image;
  const { canvas, pen } = canvasOf(width, height);
  pen.drawImage(image, 0, 0);
  const pixels = pen.getImageData(0, 0, width, height);
  trimEdge(pixels.data, width, height, Math.max(2, Math.round(Math.max(width, height) * 0.007)));
  const solid = Uint8Array.from({ length: width * height }, (_, i) => (pixels.data[i * 4 + 3] > 200 ? 1 : 0));
  const outline =
    photo.outline ??
    readOutline(
      solid.map((cell) => 1 - cell),
      width,
      height,
      photo,
    );
  // Read before the holes are filled in.
  const before = pixels.data.slice();
  const look: Look = (x, y) => {
    const at = (Math.floor(y * height) * width + Math.floor(x * width)) * 4;
    if (x < 0 || x >= 1 || y < 0 || y >= 1 || before[at + 3] < 200 || other[at / 4]) return undefined;
    return (before[at] + before[at + 1] + before[at + 2]) / 3;
  };

  borrow(pixels.data, width, height, ((photo.left + photo.right) / 2) * width);
  for (let i = 0; i < solid.length; i++) solid[i] = pixels.data[i * 4 + 3] > 200 ? 1 : 0;
  spread(pixels.data, width, height);
  const { relief, other } = delight(pixels.data, solid, width, height, (photo.right - photo.left) * width);
  pen.putImageData(pixels, 0, 0);

  const { left, top } = patchOf(look, photo);
  const span = photo.right - photo.left;
  const size = { width: Math.max(8, span * PATCH.width * width), height: Math.max(8, PATCH.height * height) };
  const patch = canvasOf(size.width, size.height);
  patch.pen.drawImage(canvas, -left * width, -top * height);
  const cloth = patch.pen.getImageData(0, 0, patch.canvas.width, patch.canvas.height);
  // Only the cloth itself is repeated; what lies on it is cut out with some room around it.
  const near = Math.max(1, Math.round(width * 0.006));
  for (let i = 0; i < patch.canvas.width * patch.canvas.height; i++) {
    const x = (i % patch.canvas.width) + Math.round(left * width);
    const y = Math.floor(i / patch.canvas.width) + Math.round(top * height);
    const marked = [-near, 0, near].some((dy) =>
      [-near, 0, near].some((dx) => {
        const [u, v] = [x + dx, y + dy];
        return u >= 0 && v >= 0 && u < width && v < height && other[v * width + u];
      }),
    );
    if (marked) cloth.data[i * 4 + 3] = 0;
  }
  spread(cloth.data, patch.canvas.width, patch.canvas.height);
  flatten(cloth.data, patch.canvas.width, patch.canvas.height);
  patch.pen.putImageData(cloth, 0, 0);

  // Large holes get the plain cloth itself, because a smear of colours never looks like cloth.
  const deep = insideOf(solid, width, height, Math.max(3, Math.round(width * 0.012)));
  const [wide, tall] = [patch.canvas.width, patch.canvas.height];
  const mirror = (at: number, size: number) => {
    const turn = at % (size * 2);
    return turn < size ? turn : size * 2 - 1 - turn;
  };
  for (let i = 0; i < deep.length; i++) {
    if (!deep[i]) continue;
    const from = (mirror(Math.floor(i / width), tall) * wide + mirror(i % width, wide)) * 4;
    for (let c = 0; c < 3; c++) {
      pixels.data[i * 4 + c] = pixels.data[i * 4 + c] * (1 - deep[i]) + cloth.data[from + c] * deep[i];
    }
  }

  // Mirrored both ways, so neighbouring copies always meet in the same colour.
  const { canvas: swatch, pen: tile } = canvasOf(patch.canvas.width * 2, patch.canvas.height * 2);
  for (const [x, y] of [
    [1, 1],
    [-1, 1],
    [1, -1],
    [-1, -1],
  ]) {
    tile.setTransform(x, 0, 0, y, x < 0 ? swatch.width : 0, y < 0 ? swatch.height : 0);
    tile.drawImage(patch.canvas, 0, 0);
  }
  return {
    front: pixels,
    outline,
    relief,
    swatch,
    share: { width: swatch.width / width, height: swatch.height / height },
  };
}

const ready = new Map<string, Promise<PhotoCloth>>();
const MOST_READY = 12;

/** Prepared once per photo: trying the garment with something else does not do the work again. */
export function photoCloth(photo: GarmentPhoto): Promise<PhotoCloth> {
  const key = `${photo.left} ${photo.right} ${photo.src}`;
  const known = ready.get(key);
  if (known) return known;
  const made = prepare(photo);
  ready.set(key, made);
  made.catch(() => ready.delete(key));
  if (ready.size > MOST_READY) ready.delete(ready.keys().next().value as string);
  return made;
}
