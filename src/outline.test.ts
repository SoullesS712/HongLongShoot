import { describe, expect, it } from 'vitest';
import { cutFromPhoto, readOutline, smoothOutline } from './outline';
import type { PhotoOutline } from './types';

type Cloth = (x: number, y: number) => boolean;

/** Outline of a drawing that says for every place, as shares of the picture, whether there is cloth. */
function outlineOf(height: number, cloth: Cloth, trunk = { left: 0, right: 1 }): PhotoOutline {
  const width = 200;
  const tall = Math.round(width * height);
  const mask = new Uint8Array(width * tall);
  for (let i = 0; i < mask.length; i++) mask[i] = cloth((i % width) / width, Math.floor(i / width) / tall) ? 0 : 1;
  return readOutline(mask, width, tall, trunk);
}

const within = (x: number, half: number) => Math.abs(x - 0.5) < half;

describe('the cut in a photo', () => {
  it('tells a top with short sleeves from one with long sleeves', () => {
    const trunk = { left: 0.25, right: 0.75 };
    const shoulders: Cloth = (x, y) => within(x, 0.25) || (y < 0.3 && within(x, 0.5));
    const short = outlineOf(0.75, shoulders, trunk);
    const long = outlineOf(0.8, (x, y) => shoulders(x, y) || (y < 0.9 && !within(x, 0.36)), trunk);
    expect(short.rows[20][0]).toBeCloseTo(0.25, 1);
    expect(short.rows[20][3]).toBeCloseTo(0.75, 1);
    expect(cutFromPhoto(short, 'tee').sleeve).toBe('short');
    expect(cutFromPhoto(long, 'tee').sleeve).toBe('long');
  });

  it('makes a longer picture a longer garment', () => {
    for (const kind of ['tee', 'skirt', 'shorts', 'dress'] as const) {
      const times = kind === 'dress' ? 2 : 1;
      const hems = [0.7, 1, 1.5].map(
        (height) =>
          cutFromPhoto(
            outlineOf(height * times, () => true),
            kind,
          ).shape?.hem ?? 0,
      );
      expect(hems[1], kind).toBeGreaterThanOrEqual(hems[0]);
      expect(hems[2], kind).toBeGreaterThan(hems[0]);
    }
  });

  it('sees how far a skirt opens', () => {
    const hemOf = (outline: PhotoOutline) => cutFromPhoto(outline, 'skirt').shape?.skirt?.[4][1] ?? 0;
    expect(hemOf(outlineOf(1.2, () => true))).toBeLessThan(1.15);
    expect(hemOf(outlineOf(0.8, (x, y) => within(x, 0.17 + 0.33 * y)))).toBeGreaterThan(1.5);
  });

  it('finds both legs, and more room in wide ones', () => {
    const legs = (half: number) =>
      outlineOf(2, (x, y) => (y < 0.25 ? within(x, 0.4) : Math.abs(Math.abs(x - 0.5) - 0.25) < half));
    const [slim, wide] = [legs(0.1), legs(0.2)];
    expect(slim.rows[25][2] - slim.rows[25][1]).toBeGreaterThan(0.2);
    const room = (outline: PhotoOutline) => cutFromPhoto(outline, 'trousers').shape?.leg?.[4][1] ?? 0;
    expect(room(wide)).toBeGreaterThan(room(slim) + 1);
  });

  it('keeps every number usable when the cut-out is in pieces', () => {
    const broken = outlineOf(1.1, (x, y) => (y < 0.4 || y > 0.6) && Math.sin(x * 40) * Math.cos(y * 31) > 0.1);
    for (const kind of ['tee', 'tank', 'shirt', 'knit', 'outer', 'dress', 'skirt', 'trousers', 'shorts'] as const) {
      expect(JSON.stringify(cutFromPhoto(broken, kind)), kind).not.toMatch(/null/);
    }
    for (const straight of [true, false]) {
      const at = smoothOutline(broken, straight);
      for (const share of [0, 0.3, 0.77, 1]) expect(at(share).every(Number.isFinite)).toBe(true);
    }
  });

  it('leaves older photos without an outline as they were', () => {
    expect(cutFromPhoto(undefined, 'shirt')).toEqual({});
  });
});
