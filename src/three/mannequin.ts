import type { Body } from '../body';
import { armRings, curve, handScale, legSection, SQUARE, torsoSolid, wristOf, type Mesh, type Ring } from './solid';

/*
 * Shop-window mannequin: one smooth skin without a face, hair, fingers or toes. The parts are distance fields that
 * flow into each other, and the surface is read from a grid, so there are no seams. Nothing here needs three.js.
 */

/** Signed distance in one horizontal slice, negative inside. */
type Slice = (x: number, z: number) => number;
type Field = (y: number) => Slice;

interface Box {
  x: [number, number];
  y: [number, number];
  z: [number, number];
}

/** How softly a bare arm grows out of the trunk, in cm. Sleeveless cloth follows the same curve. */
export const SHOULDER = 4;
const FAR = 99;
const CELL = 0.9;

/** Smallest of two distances, rounded off where they meet within `reach` cm. */
function blend(a: number, b: number, reach: number): number {
  const near = Math.max(0, 1 - Math.abs(a - b) / reach);
  return Math.min(a, b) - (near * near * reach) / 4;
}

interface Stack {
  section: (y: number) => Ring;
  from: number;
  to: number;
  /** Extra reach in cm for details, by height and angle. */
  push?: (y: number, angle: number) => number;
}

const stack =
  ({ section, from, to, push }: Stack): Field =>
  (y) => {
    const beyond = Math.max(0, from - y, y - to);
    if (beyond > 8) return () => FAR;
    const at = Math.min(to, Math.max(from, y));
    const ring = section(at);
    return (x, z) => {
      const dx = x - ring.x;
      const dz = z - ring.z;
      const reach = Math.sqrt(Math.abs(dx / ring.hw) ** (2 / SQUARE) + (dz / ring.hd) ** 2) || 1e-4;
      let level = Math.hypot(dx, dz) * (1 - 1 / reach);
      if (push && Math.abs(level) < 4) level -= push(at, Math.atan2(dz / ring.hd, dx / ring.hw));
      return beyond > 0 ? Math.hypot(Math.max(0, level), beyond) : level;
    };
  };

type Ball = [x: number, y: number, z: number, radius: number];

const capsule =
  ([ax, ay, az, ar]: Ball, [bx, by, bz, br]: Ball): Field =>
  (y) => {
    const [ux, uy, uz] = [bx - ax, by - ay, bz - az];
    const length = ux * ux + uy * uy + uz * uz;
    return (x, z) => {
      const t = Math.min(1, Math.max(0, ((x - ax) * ux + (y - ay) * uy + (z - az) * uz) / length));
      return Math.hypot(x - ax - ux * t, y - ay - uy * t, z - az - uz * t) - (ar + (br - ar) * t);
    };
  };

const join =
  (first: Field, second: Field, reach: number): Field =>
  (y) => {
    const [a, b] = [first(y), second(y)];
    return (x, z) => blend(a(x, z), b(x, z), reach);
  };

/** Smooth egg, narrower at the chin. */
function head(body: Body): Field {
  const { rx, ry, cy } = body.head;
  const bottom = -cy - ry;
  const hw = curve([
    [0, 0.08],
    [0.02, 0.26],
    [0.07, 0.45],
    [0.16, 0.65],
    [0.3, 0.84],
    [0.46, 0.96],
    [0.62, 1],
    [0.76, 0.93],
    [0.88, 0.72],
    [0.96, 0.43],
    [1, 0.08],
  ]);
  const hd = curve([
    [0, 0.08],
    [0.02, 0.28],
    [0.07, 0.47],
    [0.16, 0.66],
    [0.3, 0.83],
    [0.46, 0.94],
    [0.62, 1],
    [0.76, 0.95],
    [0.88, 0.74],
    [0.96, 0.44],
    [1, 0.08],
  ]);
  const z = curve([
    [0, 4.4],
    [0.16, 3],
    [0.36, 1.6],
    [0.6, 0.5],
    [1, -0.2],
  ]);
  const size = ry / 10.7;
  return stack({
    section: (y) => {
      const t = (y - bottom) / (ry * 2);
      return { x: 0, z: z(t) * size, hw: rx * 1.02 * hw(t), hd: ry * 0.88 * hd(t), bump: 0 };
    },
    from: bottom,
    to: bottom + ry * 2,
  });
}

/** Right arm with a mitten for a hand: fingers together, thumb a little apart. */
function arm(body: Body, to: number): Field {
  const { x, y, z } = wristOf(body);
  const s = handScale(body);
  const rings = armRings(body, [
    { y: y - 2.2 * s, x: x - 0.05, z: z + 0.4 * s, hw: 1.5 * s, hd: 2.6 * s },
    { y: y - 5 * s, x, z: z + 0.9 * s, hw: 1.55 * s, hd: 3.5 * s },
    { y: y - 8.2 * s, x: x - 0.1 * s, z: z + s, hw: 1.35 * s, hd: 3.65 * s },
    { y: y - 11.4 * s, x: x - 0.5 * s, z: z + s, hw: 1.15 * s, hd: 3.3 * s },
    { y: y - 14.2 * s, x: x - 1.1 * s, z: z + 0.9 * s, hw: 0.95 * s, hd: 2.6 * s },
    { y: y - 16.2 * s, x: x - 1.6 * s, z: z + 0.8 * s, hw: 0.66 * s, hd: 1.6 * s },
    { y: y - 17 * s, x: x - 1.8 * s, z: z + 0.8 * s, hw: 0.2 * s, hd: 0.5 * s },
  ]);
  const thumb = capsule([x - 0.3 * s, y - 3 * s, z + 2.4 * s, 1.15 * s], [x - 1 * s, y - 9 * s, z + 5.4 * s, 0.78 * s]);
  return join(stack({ ...rings, to: Math.min(rings.to, to) }), thumb, 1.6 * s);
}

const CORNERS = Array.from({ length: 8 }, (_, corner) => [corner & 1, (corner >> 1) & 1, (corner >> 2) & 1]);
const EDGES = CORNERS.flatMap((_, corner) =>
  [1, 2, 4].filter((bit) => !(corner & bit)).map((bit) => [corner, corner | bit]),
);

/** Reads the surface of a field from a grid (surface nets). Normals come from the field, so shading is smooth. */
function skinOf(field: Field, { x, y, z }: Box): Mesh {
  const count = ([from, to]: [number, number]) => Math.ceil((to - from) / CELL) + 1;
  const [nx, ny, nz] = [count(x), count(y), count(z)];
  const layer = nx * nz;
  const values = new Float32Array(layer * ny);
  for (let j = 0; j < ny; j++) {
    const slice = field(y[0] + j * CELL);
    for (let k = 0; k < nz; k++) {
      const row = j * layer + k * nx;
      for (let i = 0; i < nx; i++) values[row + i] = slice(x[0] + i * CELL, z[0] + k * CELL);
    }
  }

  // The grid runs x, z, y.
  const steps = [1, nx, layer];
  const offsets = CORNERS.map(([a, b, c]) => a + b * nx + c * layer);
  const vertexAt = new Int32Array(values.length).fill(-1);
  const positions: number[] = [];
  const normals: number[] = [];
  const front: number[] = [];

  const addVertex = (i: number, j: number, k: number, at: number) => {
    const spot = [0, 0, 0];
    let crossings = 0;
    for (const [from, to] of EDGES) {
      const [a, b] = [values[at + offsets[from]], values[at + offsets[to]]];
      if (a < 0 === b < 0) continue;
      const t = a / (a - b);
      for (let axis = 0; axis < 3; axis++) {
        spot[axis] += CORNERS[from][axis] + (CORNERS[to][axis] - CORNERS[from][axis]) * t;
      }
      crossings += 1;
    }
    const [a, b, c] = spot.map((value) => value / crossings);
    vertexAt[at] = positions.length / 3;
    positions.push(x[0] + (i + a) * CELL, y[0] + (j + c) * CELL, z[0] + (k + b) * CELL);

    const slope = [0, 0, 0];
    for (let corner = 0; corner < 8; corner++) {
      const [p, q, r] = CORNERS[corner];
      const share = (p ? a : 1 - a) * (q ? b : 1 - b) * (r ? c : 1 - c);
      const node = at + offsets[corner];
      for (let axis = 0; axis < 3; axis++) {
        const [ahead, behind] = [values[node + steps[axis]], values[node - steps[axis]]];
        slope[axis] += ((ahead ?? values[node]) - (behind ?? values[node])) * share;
      }
    }
    const length = Math.hypot(...slope) || 1;
    normals.push(slope[0] / length, slope[2] / length, slope[1] / length);
  };

  for (let j = 0; j < ny - 1; j++) {
    for (let k = 0; k < nz - 1; k++) {
      for (let i = 0; i < nx - 1; i++) {
        const at = j * layer + k * nx + i;
        let inside = 0;
        for (const offset of offsets) if (values[at + offset] < 0) inside += 1;
        if (inside > 0 && inside < 8) addVertex(i, j, k, at);
      }
    }
  }

  // Every grid edge that crosses the surface becomes a square between the four cells around it.
  for (let at = layer; at < values.length - layer; at++) {
    const here = values[at] < 0;
    for (let axis = 0; axis < 3; axis++) {
      if (here === values[at + steps[axis]] < 0) continue;
      const [u, v] = [steps[(axis + 1) % 3], steps[(axis + 2) % 3]];
      const [a, b, c, d] = [at, at - u, at - u - v, at - v].map((cell) => vertexAt[cell]);
      if (Math.min(a, b, c, d) < 0) continue;
      if (here) front.push(a, c, b, a, d, c);
      else front.push(a, b, c, a, c, d);
    }
  }
  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    flat: new Float32Array((positions.length / 3) * 2),
    front,
    back: [],
  };
}

export interface Skin {
  mesh: Mesh;
  /** Right side only, to be mirrored. */
  paired: boolean;
}

export interface Covered {
  /** Lower end of the sleeves, if there are any. */
  sleeve?: number;
  /** Hem of the trousers, skirt or dress. */
  hem: number;
}

const known = new Map<string, Mesh>();

/** The same body is dressed again and again, so its skin is kept for a while. */
function remembered(body: Body, part: string, make: () => Mesh): Mesh {
  const key = part + JSON.stringify(body);
  const mesh = known.get(key) ?? make();
  known.delete(key);
  known.set(key, mesh);
  if (known.size > 12) known.delete(known.keys().next().value as string);
  return mesh;
}

/** Only the skin that clothes leave bare: less to draw, and it can never come through the cloth. */
export function mannequin(body: Body, { sleeve, hem }: Covered): Skin[] {
  const from = -body.y.bust - 10;
  const trunk = join(stack({ ...torsoSolid(body), from }), head(body), 3.2);
  const wrist = wristOf(body);
  const s = handScale(body);
  const low = wrist.y - 19 * s;
  const wide = wrist.x + 7;
  const shoulder = armRings(body).to;
  const top = body.height + 2;
  const deep: [number, number] = [-body.half.bust * 0.8 - 6, body.half.bust * 0.85 + 8];

  const legTo = Math.min(hem + 10, -body.y.crotch);
  const size = body.leg[0].w * 1.2;
  const legs: Box = {
    x: [Math.min(...body.leg.map(({ x, w }) => x - w)) - 3, Math.max(...body.leg.map(({ x, w }) => x + w)) + 4],
    y: [-2, legTo + 2],
    z: [-Math.max(size, 8 * s) - 4, Math.max(size, 16 * s) + 4],
  };
  const leg = stack({ section: legSection(body), from: 0, to: legTo });
  const skins: Skin[] = [{ mesh: remembered(body, `legs ${legTo}`, () => skinOf(leg, legs)), paired: true }];

  if (sleeve === undefined) {
    // Symmetrical, so one field covers both arms.
    const limb = arm(body, shoulder);
    const both: Field = (y) => {
      const [a, b] = [trunk(y), limb(y)];
      return (x, z) => blend(a(x, z), b(Math.abs(x), z), SHOULDER);
    };
    return [
      ...skins,
      {
        mesh: remembered(body, 'bare', () => skinOf(both, { x: [-wide, wide], y: [low, top], z: deep })),
        paired: false,
      },
    ];
  }
  const reach = body.half.shoulder + 4;
  const armTo = Math.min(shoulder, sleeve + 5);
  const thick = body.arm[0].w * 1.3;
  const sides: Box = {
    x: [body.arm[0].x - body.arm[0].w - 3, wide],
    y: [low, armTo + 2],
    z: [-thick - 5, Math.max(thick, wrist.z + 8 * s) + 2],
  };
  return [
    ...skins,
    {
      mesh: remembered(body, 'trunk', () => skinOf(trunk, { x: [-reach, reach], y: [from - 2, top], z: deep })),
      paired: false,
    },
    { mesh: remembered(body, `arm ${armTo}`, () => skinOf(arm(body, armTo), sides)), paired: true },
  ];
}
