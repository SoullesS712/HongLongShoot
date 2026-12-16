import type { Mesh, Solid } from './solid';

/*
 * Lets cloth hang. A garment starts as a smooth stack of rings; here its threads keep their length while gravity pulls
 * it down over whatever is worn beneath it, so spare cloth falls into folds by itself. Nothing here needs three.js.
 */

/** How one garment is held and what its cloth is like. */
export interface Hang {
  /** How freely the cloth moves at a height: 0 where it is sewn or held, 1 where it hangs. */
  free: (y: number) => number;
  /** Extra length of the cloth between its two ends, as a share. It piles up into creases. */
  spare?: number;
  /** Resistance against folding, from 0 for silk to 1 for a stiff coat. */
  stiff: number;
  /** The cloth stays on this side of the middle, next to the other trouser leg. */
  half?: boolean;
}

/** Vertices around a hanging garment. A multiple of four, like every ring. */
export const AROUND = 96;
const LIP = 3;

/** Distance from an axis to the outside of everything worn so far, by height and angle. */
export class Shell {
  private static readonly TURNS = 96;
  private static readonly STEP = 0.8;
  private readonly rows: number;
  private readonly reach: Float32Array;
  private readonly middle: Float32Array;

  constructor(solid: Solid, meshes: Mesh[]) {
    const { TURNS, STEP } = Shell;
    const low = solid.from - 12;
    this.rows = Math.ceil((solid.to - low) / STEP) + 2;
    this.reach = new Float32Array(this.rows * TURNS);
    this.middle = new Float32Array(this.rows * 2);
    for (let row = 0; row < this.rows; row++) {
      const { x, z } = solid.section(Math.min(solid.to, Math.max(solid.from, low + row * STEP)));
      this.middle.set([x, z], row * 2);
    }
    this.low = low;
    for (const mesh of meshes) this.add(mesh);
    this.spread();
  }

  private readonly low: number;

  private add({ positions, front, back }: Mesh) {
    const { TURNS, STEP } = Shell;
    const point = (x: number, y: number, z: number) => {
      const row = Math.round((y - this.low) / STEP);
      if (row < 0 || row >= this.rows) return;
      const dx = x - this.middle[row * 2];
      const dz = z - this.middle[row * 2 + 1];
      const turn = Math.round(((Math.atan2(dz, dx) / (Math.PI * 2) + 1) % 1) * TURNS) % TURNS;
      const at = row * TURNS + turn;
      this.reach[at] = Math.max(this.reach[at], Math.hypot(dx, dz));
    };
    for (const index of [front, back]) {
      for (let i = 0; i < index.length; i += 3) {
        const [a, b, c] = [index[i] * 3, index[i + 1] * 3, index[i + 2] * 3];
        point(positions[a], positions[a + 1], positions[a + 2]);
        // Halfway along the sides as well, so no slot between two vertices is missed.
        for (const [p, q] of [
          [a, b],
          [b, c],
          [c, a],
        ]) {
          point(
            (positions[p] + positions[q]) / 2,
            (positions[p + 1] + positions[q + 1]) / 2,
            (positions[p + 2] + positions[q + 2]) / 2,
          );
        }
      }
    }
  }

  /** Every slot takes the largest of its neighbours, so cloth between two of them stays outside too. */
  private spread() {
    const { TURNS } = Shell;
    const from = this.reach.slice();
    for (let row = 0; row < this.rows; row++) {
      for (let turn = 0; turn < TURNS; turn++) {
        let most = 0;
        for (let j = Math.max(0, row - 1); j <= Math.min(this.rows - 1, row + 1); j++) {
          for (let i = -1; i <= 1; i++) most = Math.max(most, from[j * TURNS + ((turn + i + TURNS) % TURNS)]);
        }
        this.reach[row * TURNS + turn] = most;
      }
    }
  }

  /** Moves points that are inside back out, and slows them down there. */
  keepOut(points: Float64Array, before: Float64Array, loose: Float64Array, gap: number) {
    const { TURNS, STEP } = Shell;
    const { middle, reach, rows } = this;
    for (let i = 0; i < loose.length; i++) {
      if (loose[i] === 0) continue;
      const at = i * 3;
      const height = Math.min(rows - 1.001, Math.max(0, (points[at + 1] - this.low) / STEP));
      const row = Math.floor(height);
      const v = height - row;
      const dx = points[at] - (middle[row * 2] * (1 - v) + middle[row * 2 + 2] * v);
      const dz = points[at + 2] - (middle[row * 2 + 1] * (1 - v) + middle[row * 2 + 3] * v);
      const far = Math.sqrt(dx * dx + dz * dz) || 1e-4;
      const turn = (Math.atan2(dz, dx) / (Math.PI * 2) + 1) * TURNS;
      const low = Math.floor(turn);
      const u = turn - low;
      const [a, b] = [low % TURNS, (low + 1) % TURNS];
      const here = row * TURNS;
      const wall =
        (reach[here + a] * (1 - u) + reach[here + b] * u) * (1 - v) +
        (reach[here + TURNS + a] * (1 - u) + reach[here + TURNS + b] * u) * v;
      if (wall === 0 || far >= wall + gap) continue;
      const push = ((wall + gap - far) / far) * Math.min(1, loose[i] * 4);
      points[at] += dx * push;
      points[at + 2] += dz * push;
      // Cloth sticks a little to what it lies on.
      for (let k = 0; k < 3; k++) before[at + k] += (points[at + k] - before[at + k]) * 0.35;
    }
  }
}

/** Threads between vertices that lie this far apart on the grid: [around, up, how strictly they keep their length]. */
const threadsOf = (stiff: number): [number, number, number][] => [
  [1, 0, 1],
  [0, 1, 1],
  [1, 1, 0.4],
  [-1, 1, 0.4],
  [2, 0, 0.04 + stiff * 0.4],
  [0, 2, 0.04 + stiff * 0.4],
  [5, 0, stiff * 0.12],
  [0, 5, stiff * 0.12],
];

/** Brings every thread back to its length. */
function pullThreads(points: Float64Array, pairs: Int32Array, rest: Float64Array, share: number) {
  for (let n = 0, m = 0; n < pairs.length; n += 2, m += 3) {
    const p = pairs[n];
    const q = pairs[n + 1];
    const dx = points[p] - points[q];
    const dy = points[p + 1] - points[q + 1];
    const dz = points[p + 2] - points[q + 2];
    const pull = 1 - (rest[m] * share) / (Math.sqrt(dx * dx + dy * dy + dz * dz) + 1e-9);
    const s = pull * rest[m + 1];
    const t = pull * rest[m + 2];
    points[p] -= dx * s;
    points[p + 1] -= dy * s;
    points[p + 2] -= dz * s;
    points[q] += dx * t;
    points[q + 1] += dy * t;
    points[q + 2] += dz * t;
  }
}

const STEPS = 130;
const PULL = 0.005;
const CALM = 0.97;

/** Where every vertex of the garment's grid ends up. `mesh` comes from `build` with AROUND vertices per ring. */
export function drape(mesh: Mesh, solid: Solid, hang: Hang, shell: Shell, gap: number): Mesh {
  const first = solid.lip ? LIP * AROUND : 0;
  const rows = solid.rows + 1;
  const count = rows * AROUND;
  const start = mesh.positions.subarray(first * 3, (first + count) * 3);
  const points = new Float64Array(start);
  const before = new Float64Array(start);
  const loose = new Float64Array(count);
  for (let i = 0; i < count; i++) loose[i] = hang.free(start[i * 3 + 1]);

  const spare = 1 + (hang.spare ?? 0);
  // However heavy the cloth, no point gets further from where its column is held than its thread is long.
  const anchor = new Int32Array(count).fill(-1);
  const leash = new Float32Array(count);
  for (let turn = 0; turn < AROUND; turn++) {
    for (let row = rows - 2; row >= 0; row--) {
      const [i, above] = [row * AROUND + turn, (row + 1) * AROUND + turn];
      if (loose[i] === 0) continue;
      const [p, q] = [i * 3, above * 3];
      const step = Math.hypot(start[p] - start[q], (start[p + 1] - start[q + 1]) * spare, start[p + 2] - start[q + 2]);
      anchor[i] = loose[above] === 0 ? above : anchor[above];
      leash[i] = leash[above] + step;
    }
  }

  // Flared cloth is longer along its slant than the garment is tall. It is cut shorter, so its hem hangs where it should.
  let [tall, slant] = [0, 0];
  for (let turn = 0; turn < AROUND; turn++) {
    if (anchor[turn] < 0) continue;
    tall += (start[anchor[turn] * 3 + 1] - start[turn * 3 + 1]) * spare;
    slant += leash[turn];
  }
  const cut = slant > 0 ? 1 - 0.75 * Math.max(0, 1 - tall / slant) : 1;

  const threads = threadsOf(hang.stiff).flatMap(([across, up, keep]) => {
    if (keep < 0.015) return [];
    const pairs: number[] = [];
    // Length, and how much of a correction each end takes.
    const rest: number[] = [];
    // From the top down, so the weight is passed on within one round.
    for (let row = rows - 1 - up; row >= 0; row--) {
      for (let turn = 0; turn < AROUND; turn++) {
        const a = row * AROUND + turn;
        const b = (row + up) * AROUND + ((turn + across + AROUND) % AROUND);
        if (loose[a] + loose[b] === 0) continue;
        const [p, q] = [a * 3, b * 3];
        const long = (start[p + 1] - start[q + 1]) * (1 + (spare - 1) * Math.min(1, loose[a] + loose[b]));
        const size = Math.hypot(start[p] - start[q], long, start[p + 2] - start[q + 2]);
        if (size < 1e-3) continue;
        pairs.push(p, q);
        rest.push(size, (keep * loose[a]) / (loose[a] + loose[b]), (keep * loose[b]) / (loose[a] + loose[b]));
      }
    }
    return [{ pairs: new Int32Array(pairs), rest: new Float64Array(rest), up }];
  });

  // A little unevenness, or perfectly even cloth would not know where to fold.
  for (let i = 0; i < count; i++) {
    const turn = ((i % AROUND) / AROUND) * Math.PI * 2;
    const y = start[i * 3 + 1];
    const wave =
      0.12 * Math.sin(turn * 7 + y * 0.11) +
      0.1 * Math.sin(turn * 13 - y * 0.23 + 1.3) +
      0.08 * Math.sin(y * 0.9 + turn * 3);
    const { x, z } = solid.section(y);
    const [dx, dz] = [start[i * 3] - x, start[i * 3 + 2] - z];
    const far = Math.hypot(dx, dz) || 1;
    points[i * 3] += (dx / far) * wave * loose[i];
    points[i * 3 + 2] += (dz / far) * wave * loose[i];
  }

  for (let step = 0; step < STEPS; step++) {
    for (let i = 0; i < count; i++) {
      if (loose[i] === 0) continue;
      for (let k = 0; k < 3; k++) {
        const at = i * 3 + k;
        const now = points[at];
        points[at] = now + (now - before[at]) * CALM - (k === 1 ? PULL * loose[i] : 0);
        before[at] = now;
      }
    }
    // Shortened little by little; a sudden pull would throw the cloth up.
    const size = 1 - (1 - cut) * Math.min(1, step / (STEPS * 0.6));
    for (const { pairs, rest, up } of threads) pullThreads(points, pairs, rest, up > 0 ? size : 1);
    for (let i = 0; i < count; i++) {
      if (anchor[i] < 0) continue;
      const [p, q] = [i * 3, anchor[i] * 3];
      const dx = points[p] - points[q];
      const dy = points[p + 1] - points[q + 1];
      const dz = points[p + 2] - points[q + 2];
      const far = Math.sqrt(dx * dx + dy * dy + dz * dz);
      const most = leash[i] * size;
      if (far <= most) continue;
      const pull = ((far - most) / far) * Math.min(1, loose[i] * 4);
      points[p] -= dx * pull;
      points[p + 1] -= dy * pull;
      points[p + 2] -= dz * pull;
    }
    if (step % 2 === 1) shell.keepOut(points, before, loose, gap);
    if (hang.half)
      for (let at = 0; at < points.length; at += 3) if (loose[at / 3] > 0) points[at] = Math.max(0.1, points[at]);
  }
  return settle(mesh, points, loose, first);
}

/** Puts the new places into a copy of the mesh, with the turned-in hem following its edge. */
function settle(mesh: Mesh, points: Float64Array, loose: Float64Array, first: number): Mesh {
  const positions = new Float32Array(mesh.positions);
  positions.set(points, first * 3);
  // The turned-in hem lies along the inside of the folds, wherever they went.
  const up = Math.min(points.length / 3 / AROUND - 1, 2);
  for (let i = 0; i < first; i++) {
    const turn = i % AROUND;
    const [level, inwards, lower] = [
      [up, 0.42, 0],
      [0, 0.4, -0.1],
      [0, 0.2, 0.12],
    ][Math.floor(i / AROUND)];
    const at = (level * AROUND + turn) * 3;
    const [next, last] = [1, AROUND - 1].map((by) => (level * AROUND + ((turn + by) % AROUND)) * 3);
    const [dx, dz] = [points[next] - points[last], points[next + 2] - points[last + 2]];
    const size = Math.hypot(dx, dz) || 1;
    positions[i * 3] = points[at] - (dz / size) * inwards;
    positions[i * 3 + 1] = points[at + 1] - lower;
    positions[i * 3 + 2] = points[at + 2] + (dx / size) * inwards;
  }
  if (!mesh.normals) return { ...mesh, positions };
  // Near a seam the shading was blended by hand; cloth that moved is shaded the way it lies now.
  const normals = new Float32Array(mesh.normals);
  const now = normalsOf(positions, [mesh.front, mesh.back]);
  for (let i = 0; i < loose.length; i++) {
    const at = (first + i) * 3;
    if (loose[i] === 0 || !(normals[at] || normals[at + 1] || normals[at + 2])) continue;
    const share = Math.min(1, loose[i] * 2);
    for (let k = 0; k < 3; k++) normals[at + k] = normals[at + k] * (1 - share) + now[at + k] * share;
  }
  return { ...mesh, positions, normals };
}

function normalsOf(positions: Float32Array, indexes: number[][]): Float32Array {
  const normals = new Float32Array(positions.length);
  for (const index of indexes) {
    for (let i = 0; i < index.length; i += 3) {
      const [a, b, c] = [index[i] * 3, index[i + 1] * 3, index[i + 2] * 3];
      const u = [0, 1, 2].map((k) => positions[b + k] - positions[a + k]);
      const v = [0, 1, 2].map((k) => positions[c + k] - positions[a + k]);
      const out = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      for (const at of [a, b, c]) for (let k = 0; k < 3; k++) normals[at + k] += out[k];
    }
  }
  for (let at = 0; at < normals.length; at += 3) {
    const size = Math.hypot(normals[at], normals[at + 1], normals[at + 2]) || 1;
    for (let k = 0; k < 3; k++) normals[at + k] /= size;
  }
  return normals;
}

/** Collars, bands and buttons go along with the cloth they are sewn to. */
export function follow(trim: Mesh, solid: Solid, flat: Mesh, hung: Mesh): Mesh {
  const first = solid.lip ? LIP * AROUND : 0;
  const positions = new Float32Array(trim.positions);
  const tall = (solid.to - solid.from) / solid.rows;
  for (let at = 0; at < positions.length; at += 3) {
    const height = Math.min(solid.rows - 0.001, Math.max(0, (positions[at + 1] - solid.from) / tall));
    const row = Math.floor(height);
    const ring = solid.section(Math.min(solid.to, Math.max(solid.from, positions[at + 1])));
    const turn = Math.atan2((positions[at + 2] - ring.z) / ring.hd, (positions[at] - ring.x) / ring.hw);
    const around = (turn / (Math.PI * 2) + 1) * AROUND;
    const low = Math.floor(around);
    const [u, v] = [around - low, height - row];
    const vertex = (j: number, i: number) => (first + (row + j) * AROUND + ((low + i) % AROUND)) * 3;
    const corners: [number, number][] = [
      [vertex(0, 0), (1 - u) * (1 - v)],
      [vertex(0, 1), u * (1 - v)],
      [vertex(1, 0), (1 - u) * v],
      [vertex(1, 1), u * v],
    ];
    for (let k = 0; k < 3; k++) {
      for (const [corner, share] of corners) {
        positions[at + k] += (hung.positions[corner + k] - flat.positions[corner + k]) * share;
      }
    }
  }
  return { ...trim, positions, normals: undefined };
}
