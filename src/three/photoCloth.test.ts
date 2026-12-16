import { describe, expect, it } from 'vitest';
import { borrow, patchOf, spread, trimEdge } from './photoCloth';

const SIZE = 40;

/** Cloth that is dark on the left and light on the right, with a hole in it. */
function cloth(hole: (x: number, y: number) => boolean) {
  const data = new Uint8ClampedArray(SIZE * SIZE * 4);
  for (let i = 0; i < SIZE * SIZE; i++) {
    const [x, y] = [i % SIZE, Math.floor(i / SIZE)];
    const shade = x < SIZE / 2 ? 60 : 180;
    data.set(hole(x, y) ? [255, 0, 0, 0] : [shade, shade, shade, 255], i * 4);
  }
  const at = (x: number, y: number) => [...data.slice((y * SIZE + x) * 4, (y * SIZE + x) * 4 + 4)];
  return { data, at };
}

describe('photo cloth', () => {
  it('fills a hole with the cloth from the other side', () => {
    const { data, at } = cloth((x, y) => x > 28 && x < 34 && y > 10 && y < 20);
    borrow(data, SIZE, SIZE, (SIZE - 1) / 2);
    expect(at(30, 15)).toEqual([60, 60, 60, 255]);
  });

  it('fills what is missing on both sides with the colours around it', () => {
    const { data, at } = cloth((x, y) => Math.abs(x - 19.5) > 8 && Math.abs(x - 19.5) < 14 && y > 10 && y < 20);
    spread(data, SIZE, SIZE);
    const [red, green, blue, alpha] = at(30, 15);
    expect(alpha).toBe(255);
    expect(red).toBe(green);
    expect(blue).toBeGreaterThan(150);
    expect(at(9, 15)[0]).toBeLessThan(90);
  });

  it('leaves the mixed pixels at the edge out', () => {
    const { data, at } = cloth((x) => x < 10);
    trimEdge(data, SIZE, SIZE, 2);
    expect([at(11, 20)[3], at(12, 20)[3]]).toEqual([0, 255]);
  });

  it('takes the swatch from the side without a bow', () => {
    const look = (x: number, y: number) => (x > 0.55 && x < 0.75 && y < 0.8 ? 20 : 200);
    expect(patchOf(look, { left: 0, right: 1 }).left).toBeLessThan(0.2);
  });
});
