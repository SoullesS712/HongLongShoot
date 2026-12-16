import { describe, expect, it } from 'vitest';
import { boundsOf, closeGaps, findBackground, maskOf, tidy, trunkOf } from './photo';
import { bestGuess, MASK_SIDE, type Guess, type Tap } from './segment';

const WIDTH = 200;
const HEIGHT = 240;

/** A top with sleeves on a light background that fades, like a real photo. */
function picture(cloth: [number, number, number], stripe?: [number, number, number]) {
  const data = new Uint8ClampedArray(WIDTH * HEIGHT * 4);
  const inside = (x: number, y: number) =>
    y >= 40 && y < 200 && ((x >= 60 && x < 140) || (y < 90 && x >= 20 && x < 180));
  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      const back = 232 - Math.round(y * 0.08);
      const colour = inside(x, y) ? (stripe && y % 30 < 5 ? stripe : cloth) : [back, back, back - 4];
      data.set([...colour, 255], (y * WIDTH + x) * 4);
    }
  }
  return { data, inside };
}

const share = (mask: Uint8Array, inside: (x: number, y: number) => boolean, want: boolean) => {
  let total = 0;
  let cloth = 0;
  mask.forEach((cell, i) => {
    if (inside(i % WIDTH, Math.floor(i / WIDTH)) !== want) return;
    total += 1;
    if (!cell) cloth += 1;
  });
  return cloth / total;
};

describe('photo', () => {
  it('separates a garment from a fading background', () => {
    const { data, inside } = picture([47, 109, 98]);
    const mask = findBackground(data, WIDTH, HEIGHT);
    expect(share(mask, inside, true)).toBeGreaterThan(0.99);
    expect(share(mask, inside, false)).toBeLessThan(0.01);
  });

  it('keeps light stripes that match the background', () => {
    const { data, inside } = picture([38, 51, 77], [230, 230, 226]);
    const cut = findBackground(data, WIDTH, HEIGHT);
    expect(share(cut, inside, true)).toBeLessThan(0.95);
    const closed = closeGaps(cut, WIDTH, HEIGHT, 5);
    expect(share(closed, inside, true)).toBeGreaterThan(0.99);
    expect(share(closed, inside, false)).toBeLessThan(0.02);
  });

  it('finds the trunk below the sleeves', () => {
    const { data } = picture([47, 109, 98]);
    const mask = findBackground(data, WIDTH, HEIGHT);
    const box = boundsOf(mask, WIDTH, HEIGHT);
    expect([box.left, box.right, box.top, box.bottom]).toEqual([20, 179, 40, 199]);
    const trunk = trunkOf(mask, WIDTH, box);
    expect(trunk.left).toBeCloseTo(0.25, 1);
    expect(trunk.right).toBeCloseTo(0.75, 1);
  });

  it('leaves almost nothing when cloth and background match, so the app can warn', () => {
    const { data } = picture([228, 228, 224]);
    expect(boundsOf(findBackground(data, WIDTH, HEIGHT), WIDTH, HEIGHT).filled).toBeLessThan(0.05);
  });
});

/** Mask of a drawing where # is cloth and . is background; every cell is `size` pixels wide. */
const drawn = (rows: string[], size: number) => {
  const width = rows[0].length * size;
  const mask = new Uint8Array(width * rows.length * size);
  return { width, height: rows.length * size, mask: mask.map((_, i) => cellAt(rows, size, width, i)) };
};
const cellAt = (rows: string[], size: number, width: number, i: number) =>
  rows[Math.floor(i / width / size)][Math.floor((i % width) / size)] === '#' ? 0 : 1;

describe('cutting a garment out', () => {
  it('finds both edges of a jacket that is worn open', () => {
    const { mask, width, height } = drawn(Array(20).fill('..#.#####....#####.#..'), 10);
    const box = boundsOf(mask, width, height);
    const trunk = trunkOf(mask, width, box);
    expect(box.left + trunk.left * (box.right - box.left)).toBeCloseTo(40, 0);
    expect(box.left + trunk.right * (box.right - box.left)).toBeCloseTo(179, 0);
  });

  it('drops crumbs, closes pinholes and keeps what was touched', () => {
    const size = 100;
    const mask = new Uint8Array(size * size).fill(1);
    const put = (x: number, y: number, side: number, cell: number) => {
      for (let row = 0; row < side; row++) mask.fill(cell, (y + row) * size + x, (y + row) * size + x + side);
    };
    put(20, 20, 50, 0);
    put(40, 40, 1, 1);
    put(50, 50, 8, 1);
    put(2, 2, 4, 0);
    put(90, 90, 4, 0);
    const clean = tidy(mask, size, [91 * size + 91]);
    const at = (x: number, y: number) => clean[y * size + x];
    expect([at(30, 30), at(40, 40), at(53, 53), at(3, 3), at(91, 91)]).toEqual([0, 0, 1, 1, 0]);
  });

  it('scales the model grid to the picture and ignores the part beyond it', () => {
    const values = new Float32Array(4 * 4).map((_, i) => (i % 4 < 2 ? 5 : -5));
    const mask = maskOf(values, 4, 40, 20);
    expect([mask[5 * 40 + 4], mask[5 * 40 + 35], mask.length]).toEqual([0, 1, 800]);
  });

  it('shows the middle reading first, unless it goes against the taps', () => {
    const half = (upTo: number): Guess => ({
      score: 1,
      values: new Float32Array(MASK_SIDE * MASK_SIDE).map((_, i) => (i % MASK_SIDE < upTo ? 1 : -1)),
    });
    const guesses = [half(250), half(120), half(40)];
    const tap = (x: number, keep = true): Tap => ({ x, y: 0.5, keep });
    expect(bestGuess(guesses, [tap(0.1)], 100, 100)).toBe(1);
    expect(bestGuess(guesses, [tap(0.1), tap(0.8)], 100, 100)).toBe(0);
    expect(bestGuess(guesses, [tap(0.1), tap(0.3, false)], 100, 100)).toBe(2);
  });
});
