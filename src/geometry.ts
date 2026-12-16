import type { LimbPoint } from './body';

export interface Point {
  x: number;
  y: number;
  /** A corner keeps its angle; other points are smoothed. */
  corner?: boolean;
}

const round = (value: number) => Math.round(value * 100) / 100;

export const p = (x: number, y: number, corner = false): Point => ({ x, y, corner });

/** Closed path through every point (Catmull-Rom turned into Beziers). */
export function smooth(points: Point[], tension = 0.17): string {
  const count = points.length;
  const at = (index: number) => points[(index + count) % count];
  let path = `M${round(points[0].x)} ${round(points[0].y)}`;
  for (let i = 0; i < count; i++) {
    const from = at(i);
    const to = at(i + 1);
    const before = at(i - 1);
    const after = at(i + 2);
    const c1 = from.corner ? from : p(from.x + (to.x - before.x) * tension, from.y + (to.y - before.y) * tension);
    const c2 = to.corner ? to : p(to.x - (after.x - from.x) * tension, to.y - (after.y - from.y) * tension);
    path += `C${round(c1.x)} ${round(c1.y)} ${round(c2.x)} ${round(c2.y)} ${round(to.x)} ${round(to.y)}`;
  }
  return `${path}Z`;
}

/** Adds the left side to a right-hand outline that runs from the top centre to the bottom centre. */
export function mirrored(right: Point[]): Point[] {
  const left = right
    .filter((point) => Math.abs(point.x) > 0.01)
    .map((point) => ({ ...point, x: -point.x }))
    .reverse();
  return [...right, ...left];
}

/** Tapered tube around a centre line. */
export function limb(line: LimbPoint[], options: { capStart?: boolean; capEnd?: boolean } = {}): string {
  const outer: Point[] = [];
  const inner: Point[] = [];
  line.forEach((point, index) => {
    const before = line[Math.max(0, index - 1)];
    const after = line[Math.min(line.length - 1, index + 1)];
    const dx = after.x - before.x;
    const dy = after.y - before.y;
    const length = Math.hypot(dx, dy) || 1;
    const nx = dy / length;
    const ny = -dx / length;
    const corner = (index === line.length - 1 && !options.capEnd) || (index === 0 && !options.capStart);
    outer.push(p(point.x + nx * point.w, point.y + ny * point.w, corner));
    inner.unshift(p(point.x - nx * point.w, point.y - ny * point.w, corner));
  });
  const start = line[0];
  const end = line[line.length - 1];
  if (options.capStart) inner.push(p(start.x, start.y - start.w));
  if (options.capEnd) outer.push(p(end.x, end.y + end.w));
  return smooth([...outer, ...inner]);
}

/** Cuts a centre line at a given y, so a sleeve or trouser leg can stop part way down. */
export function cutAt(line: LimbPoint[], y: number): LimbPoint[] {
  const end = line.findIndex((point) => point.y > y);
  if (end <= 0) return line.map((point) => ({ ...point }));
  const from = line[end - 1];
  const to = line[end];
  const t = (y - from.y) / (to.y - from.y);
  return [...line.slice(0, end), { x: from.x + (to.x - from.x) * t, y, w: from.w + (to.w - from.w) * t }];
}
