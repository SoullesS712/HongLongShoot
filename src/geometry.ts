import type { LimbPoint } from './body';

export interface Point {
  x: number;
  y: number;
  /** A corner keeps its angle; other points are smoothed. */
  corner?: boolean;
}

const round = (value: number) => Math.round(value * 100) / 100;

export const p = (x: number, y: number, corner = false): Point => ({ x, y, corner });

/** A handle longer than half of its own stretch would throw the line past the next point. */
function handle(dx: number, dy: number, from: Point, to: Point): [number, number] {
  const most = Math.hypot(to.x - from.x, to.y - from.y) * 0.5;
  const size = Math.hypot(dx, dy);
  const share = size > most ? most / size : 1;
  return [dx * share, dy * share];
}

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
    const [ax, ay] = handle((to.x - before.x) * tension, (to.y - before.y) * tension, from, to);
    const [bx, by] = handle((after.x - from.x) * tension, (after.y - from.y) * tension, from, to);
    const c1 = from.corner ? from : p(from.x + ax, from.y + ay);
    const c2 = to.corner ? to : p(to.x - bx, to.y - by);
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

/** A centre line at a given y. */
export function lineAt(line: LimbPoint[], y: number): LimbPoint {
  const end = line.findIndex((point) => point.y > y);
  if (end <= 0) return { ...line[end < 0 ? line.length - 1 : 0], y };
  const [from, to] = [line[end - 1], line[end]];
  const t = (y - from.y) / (to.y - from.y);
  return { x: from.x + (to.x - from.x) * t, y, w: from.w + (to.w - from.w) * t };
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

/** Smooth curve through points that never overshoots them (monotone cubic). */
export function curve(points: [number, number][]): (at: number) => number {
  const sorted = [...points].sort((a, b) => a[0] - b[0]);
  const xs = sorted.map((point) => point[0]);
  const ys = sorted.map((point) => point[1]);
  const last = xs.length - 1;
  const slopes = xs.slice(0, last).map((x, i) => (ys[i + 1] - ys[i]) / (xs[i + 1] - x || 1e-6));
  const tangents = xs.map((_, i) => {
    if (i === 0) return slopes[0];
    if (i === last) return slopes[last - 1];
    if (slopes[i - 1] * slopes[i] <= 0) return 0;
    return (2 * slopes[i - 1] * slopes[i]) / (slopes[i - 1] + slopes[i]);
  });
  return (at) => {
    if (at <= xs[0]) return ys[0];
    if (at >= xs[last]) return ys[last];
    let i = 0;
    while (at > xs[i + 1]) i += 1;
    const width = xs[i + 1] - xs[i];
    const t = (at - xs[i]) / width;
    const t2 = t * t;
    const t3 = t2 * t;
    return (
      ys[i] * (2 * t3 - 3 * t2 + 1) +
      tangents[i] * width * (t3 - 2 * t2 + t) +
      ys[i + 1] * (3 * t2 - 2 * t3) +
      tangents[i + 1] * width * (t3 - t2)
    );
  };
}
