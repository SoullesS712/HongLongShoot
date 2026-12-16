import type { Body } from '../body';
import { drawTop, has, isBare, necklineOf, shapeOf } from '../shapes';
import type { ButtonState, Garment } from '../types';
import {
  curve,
  pointAt,
  SQUARE,
  joined,
  probe,
  swift,
  type Mesh,
  type Probe,
  type Section,
  type Solid,
  type Vector,
} from './solid';

/*
 * What a tailor adds to the plain shape: collars, lapels, neck bands, armhole bindings and buttons.
 * Openings are given on the flat garment in cm, x to the right and y up. Nothing here needs three.js.
 */

type Flat = [x: number, y: number];

export interface Cut {
  garment: Garment;
  button: ButtonState;
  body: Body;
  /** Lower edge of the garment. */
  hem: number;
  /** Half width of the neck opening. A jacket over a collar is wider there than its pattern says. */
  neck: number;
  /** A jacket on top keeps the collar close to the neck. */
  pressed?: boolean;
}

const topOf = (body: Body) => -body.y.neck - body.height * 0.006;
const arc = (count: number) => Array.from({ length: count + 1 }, (_, i) => (i / count) * (Math.PI / 2));

/** What is sewn around the neck. */
const styleOf = (garment: Garment): 'collar' | 'lapel' | 'high' | 'hood' | 'bare' | 'round' => {
  const { kind, neck } = garment;
  if (isBare(garment)) return 'bare';
  if (neck === 'collar' || neck === 'lapel' || neck === 'high' || neck === 'hood') return neck;
  if (neck) return 'round';
  if (kind === 'shirt') return 'collar';
  return kind === 'outer' ? 'lapel' : 'round';
};
const isOpen = ({ garment, button }: Cut) =>
  button === 'open' && garment.buttons && garment.kind !== 'dress' && !isBare(garment);

/** Where the two ends of a collar sit on the chest, right side. */
function collarEnd({ body, garment, button, neck }: Cut): Flat {
  const s = body.height / 170;
  const top = topOf(body);
  if (styleOf(garment) === 'lapel') return [neck - 0.3, top - 5.4 * s];
  return { closed: [0.15, top - 4.2 * s], relaxed: [2.5 * s, top - 4.6 * s], open: [3.6 * s, top - 4.6 * s] }[
    button
  ] as Flat;
}

/** Right edge of the opening at the front, from the side of the neck down to the centre or the hem. */
export function frontEdge(cut: Cut): Flat[] {
  const { body, garment, button, hem } = cut;
  const neck = { ...necklineOf(body, garment, button), x: cut.neck };
  const top = topOf(body);
  const path: Flat[] = [];
  const style = styleOf(garment);
  if (style === 'bare') {
    return [
      [neck.x + 12, top - neck.depth],
      [0, top - neck.depth],
    ];
  }
  if (style === 'collar' || style === 'lapel') {
    const [x, y] = collarEnd(cut);
    path.push(...arc(8).map((a): Flat => [x + (neck.x - x) * Math.cos(a), top - (top - y) * Math.sin(a)]));
  } else if (neck.vee) {
    path.push([neck.x * 0.97, top], [neck.x * 0.6, top - neck.depth * 0.42]);
  } else if (neck.square) {
    path.push([neck.x * 0.97, top], [neck.x * 0.93, top - neck.depth], [0, top - neck.depth]);
    return path;
  } else {
    const round = arc(20).map((a): Flat => [neck.x * 0.97 * Math.cos(a), top - neck.depth * Math.sin(a)]);
    if (!isOpen(cut)) return round;
    path.push(...round.filter(([x]) => x > body.half.bust * 0.26));
  }
  if (isOpen(cut)) {
    path.push([body.half.bust * 0.26, -body.y.bust], [body.half.waist * 0.36, hem]);
  } else if (button !== 'closed' || style === 'lapel' || garment.kind !== 'shirt') {
    path.push([0, top - neck.depth]);
  }
  return path;
}

/** Right edge of the neck at the back, from the side to the centre. */
export function backEdge({ body, garment, button, neck: x }: Cut): Flat[] {
  const neck = { ...necklineOf(body, garment, button), x };
  if (isBare(garment)) return frontEdge({ body, garment, button, neck: x, hem: 0 });
  const collared = ['collar', 'lapel', 'high', 'hood'].includes(styleOf(garment));
  const depth = collared ? 0.3 : Math.min(neck.depth * 0.3, 2.5);
  return arc(14).map((a) => [neck.x * 0.97 * Math.cos(a), topOf(body) - depth * Math.sin(a)]);
}

/** Right armhole of a sleeveless top, from above the shoulder down to the side. */
export function armhole({ body, garment, button }: Cut): Flat[] {
  const wide = garment.neck === 'halter' ? 1 : 3.4;
  const strap = Math.min(body.half.shoulder * 0.55, necklineOf(body, garment, button).x + wide);
  const pit = -body.y.bust + body.height * 0.018;
  const top = topOf(body);
  const [a, b, c]: Flat[] = [
    [strap, top + 4],
    [strap * 0.94, (top + pit) / 2 - 2],
    [body.half.bust + 0.4, pit],
  ];
  return Array.from({ length: 25 }, (_, i) => {
    const t = i / 24;
    const mix = (k: 0 | 1) => a[k] * (1 - t) ** 2 + 2 * b[k] * t * (1 - t) + c[k] * t * t;
    return [mix(0), mix(1)];
  });
}

/** Finds the point of a garment that lies at a place on its flat pattern. */
function place(solid: Solid, [x, y]: Flat, back = false): Vector {
  const side = Math.abs(x);
  const height = Math.min(solid.to, Math.max(solid.from, y));
  let [low, high] = [0, Math.PI / 2];
  for (let i = 0; i < 18; i++) {
    const middle = (low + high) / 2;
    if (pointAt(solid, height, middle).flat > side) low = middle;
    else high = middle;
  }
  const angle = x < 0 ? Math.PI - low : low;
  const point = pointAt(solid, height, back ? -angle : angle);
  return [point.x, height, point.z];
}

const sum = (a: Vector, b: Vector, share = 1) => a.map((value, k) => value + b[k] * share) as Vector;
const mix = (a: Vector, b: Vector, share: number) => a.map((value, k) => value + (b[k] - value) * share) as Vector;
const unit = (a: Vector): Vector => {
  const length = Math.hypot(...a) || 1;
  return a.map((value) => value / length) as Vector;
};
const cross = (a: Vector, b: Vector): Vector => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

/** Puts a point at a height above a surface. With `least` it only moves points that are too close. */
function settle(surface: Probe, point: Vector, height: number, least = false): Vector {
  let spot = point;
  for (let turn = 0; turn < 4; turn++) {
    const { gap, out } = surface(...spot);
    if (least && gap >= height) return spot;
    spot = sum(spot, out, height - gap);
  }
  return spot;
}

/** Uses the place on the garment itself, so the pattern of a flat band runs on from the cloth around it. */
const along = (mesh: Mesh): Mesh => ({
  ...mesh,
  flat: mesh.flat.map((_, i) => mesh.positions[Math.floor(i / 2) * 3 + (i % 2)]),
});

/** Triangles over rows of points. Texture coordinates are lengths in cm, so patterns keep their size. */
function sheet(rows: Vector[][]): Mesh {
  const columns = rows[0].length;
  const positions = rows.flat(2);
  const middle = rows[Math.floor(rows.length / 2)];
  const lengths = [0];
  for (let i = 1; i < columns; i++) lengths.push(lengths[i - 1] + Math.hypot(...sum(middle[i], middle[i - 1], -1)));
  const flat: number[] = [];
  const across = new Array<number>(columns).fill(0);
  rows.forEach((row, r) =>
    row.forEach((point, i) => {
      if (r > 0) across[i] += Math.hypot(...sum(point, rows[r - 1][i], -1));
      flat.push(lengths[i] - lengths[columns - 1] / 2, -across[i]);
    }),
  );
  const front: number[] = [];
  for (let r = 0; r < rows.length - 1; r++) {
    for (let i = 0; i < columns - 1; i++) {
      const at = r * columns + i;
      front.push(at, at + columns, at + 1, at + 1, at + columns, at + columns + 1);
    }
  }
  return { positions: new Float32Array(positions), flat: new Float32Array(flat), front, back: [] };
}

/** Evens out a line of points without moving its ends. */
function relax(line: Vector[], rounds: number): Vector[] {
  let points = line;
  for (let round = 0; round < rounds; round++) {
    const before = points;
    points = before.map((point, i) =>
      i === 0 || i === before.length - 1 ? point : mix(point, mix(before[i - 1], before[i + 1], 0.5), 0.5),
    );
  }
  return points;
}

/** Even steps along a path. */
function resample(path: Flat[], count: number): Flat[] {
  const lengths = [0];
  path.slice(1).forEach(([x, y], i) => lengths.push(lengths[i] + Math.hypot(x - path[i][0], y - path[i][1])));
  const total = lengths[lengths.length - 1];
  const at = ([0, 1] as const).map((k) => curve(path.map((point, i): [number, number] => [lengths[i], point[k]])));
  return Array.from({ length: count + 1 }, (_, i) => [at[0]((total * i) / count), at[1]((total * i) / count)]);
}

/** Folded cloth along an edge: it rolls over the cut, lies `lift` cm proud and ends after `width` cm. */
function band(surface: Probe, path: Vector[], width: number, lift: number, around = false): Mesh {
  const line = path.map((spot) => settle(surface, spot, 0));
  const middle = line.reduce((total, spot) => sum(total, spot, 1 / line.length), [0, 0, 0] as Vector);
  const rough = line.map((point, i) => {
    const ahead = sum(line[Math.min(line.length - 1, i + 1)], line[Math.max(0, i - 1)], -1);
    const { out } = surface(...point);
    return { point, out, across: unit(cross(out, unit(ahead))) };
  });
  // Around an opening the band lies on the side that faces away from its centre.
  const outwards = rough.reduce((total, { point, across }) => {
    const away = sum(point, middle, -1);
    return total + across[0] * away[0] + across[1] * away[1] + across[2] * away[2];
  }, 0);
  const side = around && outwards < 0 ? -1 : 1;
  const frames = rough.map((frame) => ({ ...frame, across: frame.across.map((value) => value * side) as Vector }));
  const profile: Flat[] = [
    [0.5, -0.5],
    [-0.1, -0.35],
    [-0.3, 0],
    [-0.14, lift * 0.85],
    [0.2, lift],
    [width * 0.5, lift],
    [width - 0.15, lift * 0.9],
    [width, 0.02],
  ];
  const rows = profile.map(([reach, height], row) =>
    frames.map(({ point, out, across }) => {
      const spot = sum(sum(point, across, reach), out, height);
      return row < 4 ? spot : settle(surface, spot, height);
    }),
  );
  return sheet(side === 1 ? rows : rows.map((row) => [...row].reverse()));
}

/** Where a point on the surface lies on the flat pattern. */
function flatten(solid: Solid, [x, y, z]: Vector): Flat {
  const ring = solid.section(Math.min(solid.to, y));
  const [across, depth] = [(x - ring.x) / ring.hw, (z - ring.z) / ring.hd];
  const angle = Math.atan2(Math.max(0, depth), Math.sign(across) * Math.abs(across) ** (1 / SQUARE));
  return [ring.x + ring.hw * (Math.cos(angle) * 0.5 + (1 - (2 * angle) / Math.PI) * 0.5), y];
}

/** A folded piece and the line where it ends on the cloth below. */
interface Edged {
  mesh: Mesh;
  edge: Flat[];
}

/** Highest point of the shoulder at a distance from the centre. */
function ridge(solid: Solid, x: number): number {
  let y = solid.to;
  while (y > solid.from && pointAt(solid, y, 0).x < x) y -= 0.1;
  return y;
}

/** The part of an edge that runs over cloth, starting on top of the shoulder. */
function over(solid: Solid, path: Flat[]): Flat[] {
  const kept = path.filter(([x, y]) => y <= solid.to && pointAt(solid, y, 0).x > x + 0.1);
  return [[kept[0][0], ridge(solid, kept[0][0])], ...kept];
}

interface CollarCut {
  end: Flat;
  /** Height of the stand at the back, at the side and at the front. */
  stand: [number, number, number];
  /** How far the fold leans away from the neck at the same places. */
  lean: [number, number, number];
  /** Outer edge: height at the back below the neckline, reach over the shoulder, and the collar point. */
  back: number;
  reach: number;
  point: Flat;
}

function collarCut(cut: Cut): CollarCut {
  const { body, garment, button, pressed } = cut;
  const s = body.height / 170;
  const top = topOf(body);
  const neck = cut.neck - 1.2;
  const end = collarEnd(cut);
  if (styleOf(garment) === 'lapel') {
    return {
      end,
      stand: [2.2 * s, 1.9 * s, 0.5 * s],
      lean: [-0.2, -0.3, 0.2],
      back: 2.2 * s,
      reach: 2.4 * s,
      point: [neck + 4.6 * s, top - 7.4 * s],
    };
  }
  const point: Flat = {
    closed: [4.6 * s, top - 10 * s] as Flat,
    relaxed: [neck + 2.2 * s, top - 9.4 * s] as Flat,
    open: [neck + 3.6 * s, top - 8.8 * s] as Flat,
  }[button];
  return {
    end,
    stand: [3.4 * s, 3 * s, (button === 'closed' ? 2.4 : 2.6) * s],
    lean: button === 'closed' || pressed ? [0.1, 0.1, 0.5] : [0.1, 0.4, 1.1],
    back: (pressed ? 0.9 : 1.5) * s,
    reach: (pressed ? 1.5 : 3) * s,
    point: pressed ? [point[0] - 1.2 * s, point[1]] : point,
  };
}

/**
 * Collar with a stand that rises from the neckline and a fall that folds over it and rests on the shirt.
 * Rows run from the neckline over the fold to the outer edge, columns from one front end round the neck to the other.
 */
export function collarMesh(cut: Cut, trunk: Solid): Edged {
  const { body, neck } = cut;
  const { end, stand, lean, back, reach, point } = collarCut(cut);
  const surface = probe(trunk, true);
  const top = topOf(body);
  const axis = trunk.section(top).z;
  const COLUMNS = 34;
  const over = neck + reach;
  const crest = ridge(trunk, over);
  const track = ([a, b, c]: [number, number, number]) =>
    curve([
      [0, a],
      [0.5, b],
      [1, c],
    ]);
  const [rise, tilt] = [track(stand), track(lean)];

  // Right half, from the middle of the back (0) over the shoulder (0.5) to the front end (1).
  const seam: Vector[] = [];
  const edge: Vector[] = [];
  for (let i = 0; i <= COLUMNS; i++) {
    const u = i / COLUMNS;
    const turn = u * Math.PI;
    if (u <= 0.5) {
      seam.push(place(trunk, [neck * Math.sin(turn), top - 0.3 * Math.cos(turn)], true));
      edge.push(place(trunk, [over * Math.sin(turn), top - back + (crest - top + back) * Math.sin(turn) ** 6], true));
    } else {
      const a = turn - Math.PI / 2;
      const v = (u - 0.5) * 2;
      seam.push(place(trunk, [end[0] + (neck - end[0]) * Math.cos(a), top - (top - end[1]) * Math.sin(a)]));
      edge.push(place(trunk, [over + (point[0] - over) * v ** 1.15, crest + (point[1] - crest) * v]));
    }
  }
  const outline = relax(edge, 12).map((spot) => settle(surface, spot, 0.4));
  const fold = relax(
    seam.map((spot, i) => {
      const u = i / COLUMNS;
      const away = unit([spot[0], 0, spot[2] - axis]);
      return sum([spot[0], spot[1] + rise(u), spot[2]], away, tilt(u));
    }),
    4,
  );

  const FALL = 9;
  const half = seam.map((root, i) => {
    const away = unit([fold[i][0], 0, fold[i][2] - axis]);
    const column = [sum(root, away, 0.1), mix(root, fold[i], 0.5), fold[i]];
    // The cloth rolls outwards at the fold before it falls.
    const bend = sum([fold[i][0], fold[i][1] + 0.35, fold[i][2]], away, 1);
    for (let row = 1; row <= FALL; row++) {
      const t = row / FALL;
      const spot = mix(mix(fold[i], bend, t), mix(bend, outline[i], t), t);
      column.push(settle(surface, spot, 0.4, true));
    }
    const last = column[column.length - 1];
    const before = column[column.length - 2];
    // Turned under at the edge, for thickness.
    const under = surface(...last).out;
    const on = unit(sum(last, before, -1));
    column.push(sum(sum(last, on, 0.1), under, -0.14), sum(sum(last, on, -0.6), under, -0.26));
    return column;
  });
  const whole = [
    ...half
      .slice(1)
      .reverse()
      .map((column) => column.map(([x, y, z]): Vector => [-x, y, z])),
    ...half,
  ];
  return {
    mesh: sheet(whole[0].map((_, row) => whole.map((column) => column[row])).map((row) => [...row].reverse())),
    edge: outline.slice(COLUMNS / 2).map((spot) => flatten(trunk, spot)),
  };
}

const lapelWidth = (body: Body) => {
  const s = body.height / 170;
  return curve([
    [0, 6.4 * s],
    [0.05, 7.6 * s],
    [0.14, 9.2 * s],
    [0.3, 8.2 * s],
    [0.7, 4.6 * s],
    [0.95, 1 * s],
    [1, 0.25],
  ]);
};

/** The line a lapel folds along, from the collar to the first button. */
function rollLine(cut: Cut, count: number): Flat[] {
  const { body, button } = cut;
  const [, y] = collarEnd(cut);
  const edge = frontEdge(cut);
  const low: Flat =
    button === 'open'
      ? [body.half.bust * 0.265, -body.y.bust - (4 * body.height) / 170]
      : [0.3, edge[edge.length - 1][1]];
  return resample([...edge.filter(([, at]) => at <= y + 0.01 && at > low[1] + 0.5), low], count);
}

/** A hood that lies on the back, open towards the front. */
function hoodMesh(cut: Cut, trunk: Solid): Mesh {
  const { body, neck } = cut;
  const s = body.height / 170;
  const top = topOf(body);
  const front = frontEdge({ ...cut, button: 'closed' });
  const low = front[front.length - 1][1];
  const axis = trunk.section(top).z;
  const surface = probe(trunk, true);
  const gap = isOpen(cut) ? 0.5 : 0.015;
  const STEPS = 72;
  const ROWS = 16;
  const columns = Array.from({ length: STEPS + 1 }, (_, i) => {
    // Starts and ends at the front, where the two sides meet.
    const turn = gap + (i / STEPS) * (Math.PI * 2 - gap * 2);
    const forward = Math.cos(turn);
    const back = (1 - forward) / 2;
    const spot: Flat = [neck * Math.sin(turn), forward > 0 ? top - (top - low) * forward : top + 0.3 * forward];
    const root = place(trunk, spot, forward < 0);
    const away = unit([root[0], 0, root[2] - axis]);
    const rise = curve([
      [0, 0],
      [0.22, (1.8 + 3 * back) * s],
      [0.42, (2.3 + 3.2 * back) * s],
      [0.7, (0.6 - 4.4 * back) * s],
      [1, (-2.2 - 11 * back ** 1.6) * s],
    ]);
    const out = curve([
      [0, 0],
      [0.22, 0.5 * s],
      [0.42, (1.6 + 2.2 * back) * s],
      [0.7, (3 + 4.4 * back) * s],
      [1, (2.6 + 2.4 * back) * s],
    ]);
    return Array.from({ length: ROWS + 1 }, (_row, row): Vector => {
      const t = row / ROWS;
      const point = sum([root[0], root[1] + rise(t), root[2]], away, out(t));
      return t < 0.3 ? point : settle(surface, point, t === 1 ? 0.1 : 0.45, true);
    });
  });
  return sheet(columns[0].map((_, row) => columns.map((column) => column[row])));
}

/** Thin straps from the upper edge of the front over the shoulder to the back. */
function strapMesh(cut: Cut, trunk: Solid): Mesh {
  const { body, garment, button } = cut;
  const level = topOf(body) - necklineOf(body, garment, button).depth;
  const x = Math.min(body.half.bust * 0.52, body.half.shoulder * 0.6);
  const crest = ridge(trunk, x);
  const steps = Array.from({ length: 13 }, (_, i) => level - 0.4 + ((crest - level + 0.4) * i) / 12);
  const line = [
    ...steps.map((y) => place(trunk, [x, y])),
    ...steps
      .slice(0, -1)
      .reverse()
      .map((y) => place(trunk, [x, y], true)),
  ];
  return band(probe(trunk, true), relax(line, 2), 0.9, 0.16);
}

/** A collar that stands up around the neck, as on a zipped jacket or a turtleneck. */
function standMesh(cut: Cut, trunk: Solid): Mesh {
  const { body, neck } = cut;
  const s = body.height / 170;
  const top = topOf(body);
  const front = frontEdge({ ...cut, button: 'closed' });
  const low = front[front.length - 1][1];
  const STEPS = 60;
  const rise = (shapeOf(cut.garment).stand ?? 5) * s;
  const gap = isOpen(cut) ? 0.62 : 0;
  const around = Array.from({ length: STEPS + 1 }, (_, i) => gap + (i / STEPS) * (Math.PI * 2 - gap * 2));
  const ring = around.map((turn) => {
    const forward = Math.cos(turn);
    const spot: Flat = [neck * Math.sin(turn), forward > 0 ? top - (top - low) * forward : top + 0.3 * forward];
    return place(trunk, spot, forward < 0);
  });
  const axis = trunk.section(top).z;
  const size = body.half.neck + 1.5 * s;
  const profile: Flat[] = [
    [-0.25, 0.25],
    [0, 0.3],
    [0.5, 0.35],
    [0.95, 0.4],
    [1, 0.1],
    [0.96, -0.2],
    [0.5, -0.3],
    [0, -0.3],
  ];
  const rows = profile.map(([up, out]) =>
    around.map((turn, i): Vector => {
      const share = Math.min(1, Math.max(0, up));
      const away: Vector = [Math.sin(turn), 0, Math.cos(turn)];
      const high: Vector = [away[0] * size, ring[i][1] + rise, axis + 0.6 + away[2] * size];
      return sum(mix(ring[i], high, up < 0 ? up * 0.2 : share), away, out);
    }),
  );
  return sheet(rows);
}

/** Right lapel: the front edge of a jacket folded back over the chest. */
function lapelMesh(cut: Cut, trunk: Solid): Edged {
  const { body } = cut;
  const s = body.height / 170;
  const surface = probe(trunk, true);
  const wide = lapelWidth(body);
  const ROWS = 10;
  const COLUMNS = 40;
  const roll = rollLine(cut, COLUMNS);
  const columns = roll.map((root, i) => {
    const t = i / COLUMNS;
    const width = wide(t);
    // The top edge of the lapel points slightly upwards, as a notch does.
    const lift = 2.4 * s * Math.max(0, 1 - t / 0.16) - 0.12 * width;
    const column: Vector[] = [sum(place(trunk, root), [0, 0, -0.3])];
    for (let row = 0; row <= ROWS; row++) {
      const share = row / ROWS;
      const roll01 = 0.3 + Math.sin(Math.min(1, share * 2.2) * Math.PI) * 0.5;
      const spot = place(trunk, [root[0] + width * share, root[1] + lift * share]);
      column.push(settle(surface, spot, row === 0 ? 0.1 : 0.4 + roll01));
    }
    const last = column[column.length - 1];
    column.push(sum(last, surface(...last).out, -0.64));
    return column;
  });
  return {
    mesh: sheet(columns[0].map((_, row) => columns.map((column) => column[row]))),
    edge: columns.map((column) => flatten(trunk, column[column.length - 1])),
  };
}

/** Small raised discs along the front. */
export function buttonSpots(cut: Cut, tucked: boolean): Flat[] {
  const { body, garment, button, hem } = cut;
  if (!garment.buttons || has(garment, 'zip') || has(garment, 'biker')) return [];
  const s = body.height / 170;
  const spots = drawTop(body, garment, button, tucked).buttons.map(({ x, y }): Flat => [x, -y]);
  if (has(garment, 'double')) return spots;
  if (isOpen(cut)) {
    const edge = frontEdge(cut);
    const at = curve(edge.slice(-2).map(([x, y]): [number, number] => [y, x]));
    return spots.map(([, y]) => [at(y) + 1.4, y]);
  }
  if (styleOf(garment) === 'lapel') return spots.filter((_, i) => i % 2 === 0 && i < 4);
  const first: Flat[] = garment.kind === 'shirt' && button === 'closed' ? [[0, topOf(body) - 3.6 * s]] : [];
  return [...first, ...spots.filter(([, y]) => y > hem + 2)];
}

function discMesh(solid: Solid, spot: Flat, radius: number): Mesh {
  const centre = place(solid, spot);
  const { out } = probe(solid, true)(...centre);
  const across = unit(cross([0, 1, 0], out));
  const up = cross(out, across);
  const STEPS = 18;
  const profile: Flat[] = [
    [1, 0.05],
    [1, 0.24],
    [0.86, 0.33],
    [0.66, 0.26],
    [0, 0.24],
  ];
  const rows = profile.map(([size, height]) =>
    Array.from({ length: STEPS + 1 }, (_, i) => {
      const turn = (i / STEPS) * Math.PI * 2;
      const ring = sum(sum(centre, across, Math.cos(turn) * size * radius), up, Math.sin(turn) * size * radius);
      return sum(ring, out, height);
    }),
  );
  return sheet(rows.map((row) => [...row].reverse()));
}

export interface Trims {
  /** Right edges that lie on the front of the garment, as flat lines. Cloth is darker along them. */
  edges: Flat[][];
  /** Made of the same cloth as the garment. Paired ones are the right half. */
  cloth: { mesh: Mesh; paired: boolean; facing?: boolean }[];
  buttons: Mesh[];
}

/** Turns the triangles of a trim so that it faces away from the body. Light and shadows depend on it. */
function facing(mesh: Mesh, surface: Probe): Mesh {
  const { positions, front } = mesh;
  let total = 0;
  for (let at = 0; at < front.length; at += 3 * 7) {
    const [a, b, c] = [0, 1, 2].map(
      (k) => Array.from(positions.subarray(front[at + k] * 3, front[at + k] * 3 + 3)) as Vector,
    );
    const { out } = surface(...mix(a, b, 0.5));
    const turn = cross(sum(b, a, -1), sum(c, a, -1));
    total += turn[0] * out[0] + turn[1] * out[1] + turn[2] * out[2];
  }
  if (total >= 0) return mesh;
  return { ...mesh, front: front.map((_, i) => front[i - (i % 3) + [0, 2, 1][i % 3]]) };
}

/** Everything that is sewn onto a top. */
export function trimsOf(cut: Cut, whole: Solid, tucked: boolean): Trims {
  const { garment } = cut;
  const trunk = swift(whole);
  // A collar never reaches the sleeves; a strap does touch the arm.
  const surface = garment.sleeve === 'none' ? joined(trunk, true) : probe(trunk, true);
  const cloth: Trims['cloth'] = [];
  const edges: Flat[][] = [];
  const single = (mesh: Mesh, lapel = false) =>
    cloth.push({ mesh: facing(mesh, surface), paired: false, facing: lapel });
  const pair = (mesh: Mesh, lapel = false) => cloth.push({ mesh: facing(mesh, surface), paired: true, facing: lapel });
  const style = styleOf(garment);
  const edge = frontEdge(cut);

  /** The edges of an open front, where it is not covered by a collar. */
  const openEdges = (width: number) => {
    const line = resample(edge, 70).map((spot) => place(trunk, spot));
    // Padding bulges, so its edge lies higher.
    pair(along(band(probe(trunk, true), line, width, has(garment, 'quilt') ? 0.9 : 0.12)));
  };

  if (style === 'high' || style === 'hood') {
    single(style === 'high' ? standMesh(cut, trunk) : hoodMesh(cut, trunk));
    if (isOpen(cut)) openEdges(1.2);
  } else if (style === 'collar' || style === 'lapel') {
    const collar = collarMesh(cut, trunk);
    single(collar.mesh, style === 'lapel');
    edges.push(collar.edge);
    if (style === 'lapel') {
      const lapel = lapelMesh(cut, trunk);
      pair(along(lapel.mesh), true);
      edges.push(lapel.edge);
    }
    const [, y] = collarEnd(cut);
    const below = edge.filter(([, at]) => at <= y + 0.01);
    if (below.length > 1) {
      const line = resample(below, isOpen(cut) ? 60 : 16).map((spot) => place(trunk, spot));
      pair(along(band(probe(trunk, true), line, style === 'lapel' ? 0.5 : 2.6, 0.12)));
    }
  } else if (isOpen(cut)) {
    const width = garment.kind === 'knit' || has(garment, 'rib') ? 2.6 : 1.2;
    const behind = over(trunk, backEdge(cut)).map((spot) => place(trunk, spot, true));
    const down = over(trunk, resample(edge, 70)).map((spot) => place(trunk, spot));
    // The middle of the back is an end of this line, so the two halves meet there.
    pair(band(surface, [...behind.reverse(), ...down.slice(1)], width, 0.2, true));
  } else {
    const width =
      { tee: 1.7, knit: 2.4, tank: 0.9, dress: 0.7 }[garment.kind as 'tee' | 'knit' | 'tank' | 'dress'] ?? 1;
    const straight = (): Flat[] => resample([[pointAt(trunk, edge[0][1], 0).flat, edge[0][1]], edge[1]], 24);
    const front = style === 'bare' ? straight() : over(trunk, resample(edge, 24));
    const behind = style === 'bare' ? straight() : over(trunk, backEdge(cut));
    const right = [
      ...behind.reverse().map((spot) => place(trunk, spot, true)),
      ...front.slice(1).map((spot) => place(trunk, spot)),
    ];
    const left = right
      .slice(1, -1)
      .reverse()
      .map(([x, y, z]): Vector => [-x, y, z]);
    const line = [...right, ...left];
    single(band(surface, [...line, line[0], line[1]], width, garment.kind === 'knit' ? 0.3 : 0.16, true));
  }

  if (garment.neck === 'straps') pair(strapMesh(cut, trunk));
  if (garment.sleeve === 'none' && style !== 'bare') {
    const path = over(trunk, armhole(cut));
    const front = path.map((spot) => place(trunk, spot));
    const behind = path.slice(1).map((spot) => place(trunk, spot, true));
    const line = relax([...front, ...behind.reverse(), front[0], front[1]], 3);
    pair(band(surface, line, 0.8, 0.18, true));
  }
  const size = garment.kind === 'outer' ? 1 : 0.62;
  return { edges, cloth, buttons: buttonSpots(cut, tucked).map((spot) => discMesh(trunk, spot, size)) };
}

/** Makes room in the next layer for a collar, so a jacket closes over it. */
export function clearing(base: Section, meshes: Mesh[]): Section {
  type Room = { hw: number; hd: number };
  const extra = new Map<number, Room>();
  for (const { positions } of meshes) {
    for (let at = 0; at < positions.length; at += 3) {
      const [x, y, z] = positions.slice(at, at + 3);
      const slot = Math.round(y);
      const ring = base(slot);
      const depth = Math.max(0, Math.abs(z - ring.z) - (z > ring.z ? ring.bump : 0));
      const across = Math.abs(x) / ring.hw;
      // Deeper for what lies on the chest, wider only for what reaches over the shoulders.
      const hd = depth / Math.sqrt(1 - Math.min(0.85, across) ** 2) - ring.hd;
      const hw = Math.abs(x) / Math.sqrt(Math.max(0.2, 1 - (depth / (ring.hd + Math.max(0, hd))) ** 2)) - ring.hw;
      for (let near = slot - 2; near <= slot + 2; near++) {
        const room = extra.get(near) ?? { hw: 0, hd: 0 };
        extra.set(near, { hw: Math.max(room.hw, across > 0.85 ? hw : 0), hd: Math.max(room.hd, hd) });
      }
    }
  }
  const roomAt = (slot: number) => extra.get(slot) ?? { hw: 0, hd: 0 };
  return (y) => {
    const ring = base(y);
    const low = Math.floor(y);
    const [a, b, share] = [roomAt(low), roomAt(low + 1), y - low];
    return { ...ring, hw: ring.hw + a.hw + (b.hw - a.hw) * share, hd: ring.hd + a.hd + (b.hd - a.hd) * share };
  };
}
