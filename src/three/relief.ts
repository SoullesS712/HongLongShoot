import * as THREE from 'three';
import type { Body } from '../body';
import { curve } from '../geometry';
import { has, necklineOf, shapeOf, skirtHem, trouserLegs } from '../shapes';
import type { ButtonState, Garment } from '../types';
import type { Area } from './cloth';
import { QUILT } from './solid';

/*
 * Creases, seams and bands of a garment as a height map in cm over its flat pattern. Light falls on them as if they
 * were real, without costing triangles.
 */

export type Side = 'front' | 'back' | 'sleeve';
export type Line = [x: number, y: number][];

export interface ReliefJob {
  garment: Garment;
  body: Body;
  area: Area;
  button: ButtonState;
  tucked: boolean;
  upper: boolean;
  side: Side;
  /** Heights read from the garment's photo, in cm. */
  own?: (x: number, y: number) => number;
}

export interface Relief {
  normal: THREE.CanvasTexture;
  /** Grey picture to multiply the colour with: hollows get less light. */
  shade: HTMLCanvasElement;
}

const PIXELS = 512;
/** The larger folds are real: the cloth is draped. These only add the small ones between them. */
const PAINTED = 0.45;
const DEPTH = { slim: 0.65, regular: 1, loose: 1.4 };

/** The same garment always gets the same creases. */
function dice(seed: number): (from: number, to: number) => number {
  let state = seed;
  return (from, to) => {
    state = (state * 16807) % 2147483647;
    return from + ((to - from) * state) / 2147483647;
  };
}

const bell = (value: number) => Math.exp(-value * value);

class Heights {
  readonly width: number;
  readonly height: number;
  readonly data: Float32Array;
  private readonly scale: number;

  constructor(private readonly area: Area) {
    const tall = area.top - area.bottom;
    this.scale = PIXELS / Math.max(area.half * 2, tall);
    this.width = Math.ceil(area.half * 2 * this.scale);
    this.height = Math.ceil(tall * this.scale);
    this.data = new Float32Array(this.width * this.height);
  }

  get cell() {
    return 1 / this.scale;
  }

  /** Runs over the pixels inside a box and adds what `at` returns. */
  add(x1: number, y1: number, x2: number, y2: number, at: (x: number, y: number) => number) {
    const { half, top } = this.area;
    const column = (x: number) => Math.round((x + half) * this.scale);
    const row = (y: number) => Math.round((top - y) * this.scale);
    for (let j = Math.max(0, row(Math.max(y1, y2))); j < Math.min(this.height, row(Math.min(y1, y2))); j++) {
      const y = top - (j + 0.5) / this.scale;
      for (let i = Math.max(0, column(Math.min(x1, x2))); i < Math.min(this.width, column(Math.max(x1, x2))); i++) {
        this.data[j * this.width + i] += at((i + 0.5) / this.scale - half, y);
      }
    }
  }

  /** One crease: a soft ridge with a hollow beside it, fading out at both ends. */
  crease(x1: number, y1: number, x2: number, y2: number, wide: number, high: number, bend = 0) {
    const [dx, dy] = [x2 - x1, y2 - y1];
    const length = Math.hypot(dx, dy) || 1;
    const margin = wide * 4 + Math.abs(bend);
    this.add(
      Math.min(x1, x2) - margin,
      Math.min(y1, y2) - margin,
      Math.max(x1, x2) + margin,
      Math.max(y1, y2) + margin,
      (x, y) => {
        const t = ((x - x1) * dx + (y - y1) * dy) / (length * length);
        if (t <= 0 || t >= 1) return 0;
        const arch = Math.sin(t * Math.PI);
        const off = ((x - x1) * dy - (y - y1) * dx) / length - bend * arch;
        // Wider towards the far end, the way cloth opens up away from where it is held.
        const size = wide * (0.75 + t * 0.5);
        return high * PAINTED * arch ** 0.8 * (bell(off / size) - 0.5 * bell((off - 1.7 * size) / size));
      },
    );
  }

  /** Cloth on top of cloth, with a soft edge. */
  raise(x1: number, y1: number, x2: number, y2: number, high: number) {
    const soft = 0.14;
    const inside = (value: number, a: number, b: number) =>
      Math.min(1, Math.max(0, (value - Math.min(a, b)) / soft)) *
      Math.min(1, Math.max(0, (Math.max(a, b) - value) / soft));
    this.add(x1 - soft, y1 - soft, x2 + soft, y2 + soft, (x, y) => high * inside(x, x1, x2) * inside(y, y1, y2));
  }

  /** A row of stitches pulls the cloth in. */
  stitch(line: Line) {
    line.slice(1).forEach(([x2, y2], i) => {
      const [x1, y1] = line[i];
      const [dx, dy] = [x2 - x1, y2 - y1];
      const long = dx * dx + dy * dy || 1;
      const box = [
        Math.min(x1, x2) - 0.8,
        Math.min(y1, y2) - 0.8,
        Math.max(x1, x2) + 0.8,
        Math.max(y1, y2) + 0.8,
      ] as const;
      this.add(...box, (x, y) => {
        const t = Math.min(1, Math.max(0, ((x - x1) * dx + (y - y1) * dy) / long));
        return -0.07 * bell(Math.hypot(x - x1 - dx * t, y - y1 - dy * t) / 0.22);
      });
    });
  }

  /** Slight unevenness everywhere, stretched along the length of the cloth. */
  crumple(high: number, seed: number) {
    const table = Float32Array.from({ length: 4096 }, (_, i) => {
      const value = Math.sin(i * 127.1 + seed * 17.3) * 43758.5453;
      return (value - Math.floor(value)) * 2 - 1;
    });
    const spot = (i: number, j: number) => table[((i & 63) << 6) | (j & 63)];
    const ease = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
    const noise = (x: number, y: number) => {
      const [i, j] = [Math.floor(x), Math.floor(y)];
      const [u, v] = [ease(x - i), ease(y - j)];
      const upper = spot(i, j) * (1 - u) + spot(i + 1, j) * u;
      return upper * (1 - v) + (spot(i, j + 1) * (1 - u) + spot(i + 1, j + 1) * u) * v;
    };
    // It changes slowly, so it is worked out for every fourth pixel and spread in between.
    const STEP = 4;
    const [columns, rows] = [Math.ceil(this.width / STEP) + 2, Math.ceil(this.height / STEP) + 2];
    const coarse = new Float32Array(columns * rows);
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < columns; i++) {
        const [x, y] = [(i * STEP) / this.scale, (j * STEP) / this.scale];
        const turn = x * 0.92 - y * 0.18 + 60;
        coarse[j * columns + i] = high * (noise(turn / 6, y / 13) + 0.42 * noise(turn / 2.6 + 9, y / 5 + 4));
      }
    }
    for (let j = 0; j < this.height; j++) {
      const low = Math.floor(j / STEP);
      const v = j / STEP - low;
      for (let i = 0; i < this.width; i++) {
        const left = Math.floor(i / STEP);
        const u = i / STEP - left;
        const at = low * columns + left;
        const upper = coarse[at] * (1 - u) + coarse[at + 1] * u;
        const lower = coarse[at + columns] * (1 - u) + coarse[at + columns + 1] * u;
        this.data[j * this.width + i] += upper * (1 - v) + lower * v;
      }
    }
  }
}

/** Straight seams of a garment, drawn as stitches and pressed into the relief. */
export function seamsOf({ garment, body, area, button, tucked, upper, side }: ReliefJob): Line[] {
  const { kind } = garment;
  const { half } = body;
  const wide = area.half;
  const hem = area.bottom + 0.5;
  const across = (y: number): Line => [
    [-wide, y],
    [wide, y],
  ];
  const twin = (line: Line): Line[] => [line, line.map(([x, y]) => [-x, y])];
  if (side === 'sleeve') {
    if (kind === 'shirt' && garment.sleeve === 'long') return [across(hem + 5.6), across(hem + 0.5)];
    return kind === 'knit' ? [] : [across(hem + (kind === 'shirt' ? 2.4 : 1.8))];
  }
  const lines: Line[] = [];
  if (upper) {
    const shoulder = -body.y.shoulder;
    const neckLow = -body.y.neck - body.height * 0.006 - necklineOf(body, garment, button).depth;
    if (!tucked && kind !== 'knit') lines.push(across(hem + (kind === 'shirt' ? 0.8 : 1.8)));
    if (kind === 'shirt') {
      if (side === 'back') lines.push(across(shoulder - 6));
      else if (button !== 'open' && garment.buttons) {
        for (const x of [-1.35, 1.35]) {
          lines.push([
            [x, neckLow - 1],
            [x, hem],
          ]);
        }
      }
    }
    if (kind === 'outer' && !['high', 'hood', 'vee', 'round'].includes(garment.neck ?? '')) {
      if (side === 'back') {
        lines.push([
          [0, shoulder],
          [0, hem],
        ]);
      } else {
        const y = (-body.y.waist + hem) / 2 + 3;
        lines.push(
          ...twin([
            [half.waist * 0.45, y],
            [half.waist * 0.45, y - 5],
            [half.waist * 0.95, y - 4.6],
            [half.waist * 0.95, y + 0.4],
            [half.waist * 0.45, y],
          ]),
          ...twin([
            [half.bust * 0.55, -body.y.bust - 3],
            [half.waist * 0.62, y],
          ]),
        );
      }
    }
    return lines;
  }

  const top = area.top - 0.5;
  const hip = -body.y.hip;
  lines.push(across(top - 3.6), across(hem + 2));
  if (kind === 'skirt')
    return side === 'front'
      ? lines
      : [
          ...lines,
          [
            [0, top],
            [0, hip],
          ],
        ];
  const crotch = -body.y.crotch - 1;
  lines.push([
    [0, top - 3.6],
    [0, crotch],
  ]);
  if (side === 'front') {
    lines.push(
      [
        [3.2, top - 3.6],
        [3.1, (top + crotch) / 2],
        [2.2, crotch + 4.5],
        [0, crotch + 2.4],
      ],
      ...twin([
        [half.waist * 0.62, top - 3.6],
        [half.hip * 0.9, hip + 4],
      ]),
    );
  } else {
    const y = (top + hip) / 2 + 1;
    const [a, b] = [half.hip * 0.26, half.hip * 0.72];
    lines.push(
      ...twin([
        [0, top - 8],
        [half.hip, top - 5.4],
      ]),
      ...twin([
        [a, y],
        [a, y - 12],
        [(a + b) / 2, y - 14],
        [b, y - 12],
        [b, y],
        [a, y],
      ]),
    );
  }
  return lines;
}

function creaseTop(map: Heights, { garment, body, area, button, tucked, side }: ReliefJob) {
  const roll = dice(side === 'front' ? 71 : 137);
  const deep = DEPTH[garment.fit] * (garment.kind === 'outer' ? 0.75 : 1);
  const { half } = body;
  const [shoulder, bust, waist] = [-body.y.shoulder, -body.y.bust, -body.y.waist];
  const hem = area.bottom + 0.5;
  const b = half.bust;
  const dress = garment.kind === 'dress';
  for (const s of [1, -1]) {
    const near = (value: number, spread: number) => value + roll(-spread, spread);
    if (side === 'front') {
      map.crease(
        s * b * 0.98,
        near(bust + 3, 1),
        s * b * near(0.4, 0.08),
        near(bust - 5, 2),
        1.2,
        0.26 * deep,
        s * 1.2,
      );
      map.crease(s * b, near(bust - 1, 1), s * b * near(0.52, 0.06), near(bust - 12, 2), 1.1, 0.22 * deep, s * 1.5);
      map.crease(s * half.shoulder * 0.8, shoulder - 3, s * b * near(0.62, 0.05), near(bust + 1, 1.5), 1.3, 0.2 * deep);
    } else {
      map.crease(s * b * 0.95, near(bust + 4, 1), s * b * near(0.45, 0.06), near(bust + 1, 2), 1.4, 0.24 * deep, -s);
      map.crease(s * b * near(0.5, 0.04), shoulder - 7, s * b * near(0.36, 0.06), waist - 2, 2.1, 0.34 * deep, s * 1.5);
    }
    if (tucked) {
      for (let i = 0; i < 6; i++) {
        const x = half.waist * (0.12 + i * 0.165);
        const lean = roll(0.95, 1.2);
        map.crease(s * x, waist - 1, s * x * lean, waist + roll(7, 17), 0.75, roll(0.16, 0.32) * deep, roll(-0.6, 0.6));
      }
    } else if (!dress) {
      for (const share of [0.2, 0.47, 0.76]) {
        const x = b * near(share, 0.06);
        map.crease(
          s * x * 0.94,
          near(bust - 7, 3),
          s * x * 1.05,
          hem - 3,
          roll(1.5, 2.3),
          roll(0.22, 0.4) * deep,
          roll(-1.4, 1.4),
        );
      }
    }
    map.crease(s * b, near(waist + 4, 1.5), s * b * near(0.42, 0.06), near(waist + 1, 2), 1.2, 0.2 * deep, -s * 1.4);
    map.crease(s * b, near(waist - 1, 1), s * b * near(0.55, 0.08), near(waist - 5, 1), 1, 0.14 * deep, -s);
    if (dress) {
      for (let i = 0; i < 5; i++) {
        const x = half.waist * (0.14 + i * 0.19);
        const open = area.half / half.waist;
        map.crease(s * x, waist + 2, s * x * open * 0.94, hem - 8, roll(1.2, 2), roll(0.2, 0.36) * deep, roll(-1, 1));
      }
    }
  }
  if (garment.kind === 'shirt' && garment.buttons && side === 'front' && button !== 'open')
    map.raise(-1.75, hem - 2, 1.75, shoulder, 0.13);
  if (garment.kind === 'outer' && garment.buttons && side === 'front' && button !== 'open' && !has(garment, 'zip'))
    map.raise(has(garment, 'double') ? -6.5 : -1.4, hem - 2, area.half, shoulder, 0.2);
}

function creaseSleeve(map: Heights, { garment, body, area }: ReliefJob) {
  const roll = dice(29);
  const deep = DEPTH[garment.fit];
  const [shoulder, , elbow] = body.arm;
  const long = garment.sleeve === 'long';
  const w = shoulder.w + 1.5;
  const top = -shoulder.y;
  for (let i = 0; i < 3; i++) {
    const y = top - 3 - i * 4;
    map.crease(shoulder.x - w, y, shoulder.x + w * roll(0.5, 1), y - roll(5, 9), 1, roll(0.16, 0.28) * deep, 1);
  }
  if (!long) return;
  const at = -elbow.y;
  for (let i = 0; i < 8; i++) {
    const y = at + 11 - i * 3 + roll(-0.8, 0.8);
    const strong = 1 - Math.abs(i - 3.5) / 6;
    const flip = i % 2 ? 1 : -1;
    const [a, b] = [shoulder.x - flip * w, shoulder.x + flip * w * roll(0.1, 0.7)];
    map.crease(a, y, b, y - roll(1.5, 4), roll(0.7, 1.1), 0.3 * strong * deep, roll(0.4, 1.4));
  }
  const cuff = area.bottom + 6;
  // Jackets have straight cuffs.
  for (let i = 0; i < (garment.kind === 'outer' ? 0 : 5); i++) {
    const x = shoulder.x + (i - 2) * 1.9;
    map.crease(x, cuff, x + roll(-1, 1), cuff + roll(6, 11), 0.6, roll(0.14, 0.26) * deep);
  }
  if (garment.kind === 'shirt') map.raise(0, area.bottom, area.half, cuff, 0.14);
}

function creaseBottom(map: Heights, { garment, body, area, side }: ReliefJob) {
  const roll = dice(side === 'front' ? 43 : 211);
  const deep = DEPTH[garment.fit];
  const { half, leg } = body;
  const [waist, hip, crotch, knee] = [-body.y.waist, -body.y.hip, -body.y.crotch, -body.y.knee];
  const hem = area.bottom + 0.5;
  map.raise(-area.half, waist - 4.2, area.half, area.top + 1, 0.16);
  for (const s of [1, -1]) {
    if (garment.kind === 'skirt') {
      for (let i = 0; i < 5; i++) {
        const x = half.waist * (0.1 + i * 0.2);
        const open = (area.half / half.waist) * 0.95;
        map.crease(s * x, waist - 4, s * x * open, hem - 6, roll(1.1, 1.9), roll(0.14, 0.3) * deep, roll(-1, 1));
      }
      if (garment.fit === 'slim') map.crease(s * half.hip, hip + 3, s * half.hip * 0.25, hip + 1, 1.2, 0.16);
      continue;
    }
    const x = leg[1].x + (garment.fit === 'loose' ? 1.8 : 0.3);
    const w = leg[1].w + 1;
    for (let i = 0; i < 4; i++) {
      const rise = side === 'front' ? 1.5 + i * 3 : -2 - i * 2.4;
      const high = roll(0.18, 0.3) * (1 - i * 0.16);
      map.crease(
        s * 0.6,
        crotch + 1 - i * 1.4,
        s * half.hip * roll(0.6, 0.95),
        crotch + rise + roll(-1, 1),
        0.95,
        high,
        s * 0.8,
      );
    }
    const folds = garment.kind === 'shorts' ? 0 : 5;
    for (let i = 0; i < folds; i++) {
      const y = knee + 8 - i * 3.6 + roll(-1, 1);
      const flip = i % 2 ? 1 : -1;
      map.crease(s * (x - flip * w), y, s * (x + flip * w * 0.4), y + roll(-2.5, 1), 1, roll(0.12, 0.24) * deep, 0.9);
    }
    if (garment.kind !== 'shorts' && garment.length !== 'short') {
      for (let i = 0; i < 4; i++) {
        const y = hem + 3 + i * 3.2 + roll(-0.6, 0.6);
        const flip = i % 2 ? 1 : -1;
        map.crease(s * (x - flip * w), y, s * (x + flip * w * 0.5), y + roll(0.5, 2), 1, roll(0.2, 0.32) * deep, -1.2);
      }
    }
    map.crease(s * (x + w * 0.5), crotch - 4, s * (x + w * 0.35), hem + 8, 1.8, 0.26 * deep, roll(-1, 1));
    if (garment.pattern !== 'denim') map.crease(s * x, hip - 2, s * x, hem - 6, 0.45, 0.36);
  }
}

/** Pockets, ribbing, belts and quilting. */
function raiseDetails(map: Heights, { garment, body, area, side, upper, button }: ReliefJob) {
  const hem = area.bottom + 0.5;
  const { half } = area;
  const waist = -body.y.waist;
  if (has(garment, 'rib')) {
    for (const [low, high] of [[hem, hem + (side === 'sleeve' || !upper ? 4.5 : 5.5)]]) {
      map.add(-half * 3, low, half * 3, high, (x) => 0.12 * Math.sin((x * Math.PI * 2) / 0.8) - 0.1);
    }
  }
  if (has(garment, 'quilt')) {
    map.add(-half * 3, area.bottom, half * 3, area.top, (x, y) => {
      const seam = Math.abs(Math.sin((y * Math.PI) / QUILT));
      // Small puckers run away from the stitched lines.
      return 0.5 * Math.sqrt(seam) + 0.12 * (1 - seam) * Math.sin(x * 2.6 + y * 0.7);
    });
  }
  if (side === 'sleeve') return;
  if (has(garment, 'belt') && upper) map.raise(-half, waist - 2.1, half, waist + 2.1, 0.35);
  if (has(garment, 'cuff') && !upper) map.raise(-half, hem, half, hem + 4, 0.3);
  const { tiers = 0 } = shapeOf(garment);
  if (tiers > 0) {
    const top = upper ? waist : area.top;
    map.add(-half, hem, half, upper ? area.top - body.height * 0.1 : top, (x, y) => {
      const from = upper && !shapeOf(garment).raise ? -body.y.neck - body.height * 0.106 : top;
      const down = (((from - y) / (from - hem)) * tiers) % 1;
      return (0.22 + 0.25 * down) * Math.sin(x * 1.5 + Math.sin(x * 0.6) * 1.4 + y * 0.08);
    });
  }
  if (side === 'back') return;
  if (has(garment, 'patch') && upper) {
    for (const s of [1, -1]) {
      const x = body.half.bust * 0.5 * s;
      const y = -body.y.bust + 3;
      map.raise(x - 4.4, y - 10, x + 4.4, y, 0.16);
      map.raise(x - 4.6, y - 3, x + 4.6, y + 0.6, 0.14);
    }
  }
  if (has(garment, 'placket')) {
    const low = -body.y.neck - body.height * 0.006 - necklineOf(body, garment, button).depth;
    map.raise(-1.4, low - 11, 1.4, low + 12, 0.15);
  }
  if (has(garment, 'cargo') && !upper) {
    const { legs } = trouserLegs(body, garment);
    const outer = curve(legs.map((point): [number, number] => [point.y, point.x + point.w * 0.62]));
    const y = -body.y.crotch - (garment.kind === 'shorts' ? 2 : 15);
    for (const s of [1, -1]) {
      const x = outer(-y + 8) * s;
      map.raise(x - 6, y - 17, x + 6, y, 0.4);
      map.raise(x - 6.4, y - 5, x + 6.4, y + 1, 0.35);
    }
  }
}

/** Lines where cloth is cut open or laid over itself: [line, how far it stands out]. */
export function detailLines({ garment, body, area, side, upper, button }: ReliefJob): { wrap?: Line; slit?: Line } {
  if (side !== 'front') return {};
  const hem = area.bottom + 0.5;
  const waist = -body.y.waist;
  const neck = necklineOf(body, garment, button);
  const top = upper ? -body.y.neck - body.height * 0.006 - neck.depth : area.top;
  const wrap: Line | undefined = !has(garment, 'wrap')
    ? undefined
    : upper
      ? [
          [-0.5, top + 1],
          [body.half.waist * 0.85, Math.max(waist, hem + 3)],
          [area.half * 0.42, hem],
        ]
      : [
          [body.half.waist * 0.45, top],
          [area.half * 0.42, (top + hem) / 2],
          [area.half * 0.3, hem],
        ];
  const open = upper ? -topOfSlit(body, garment, -hem) : -skirtTop(body, garment);
  const slit: Line | undefined = has(garment, 'slit')
    ? [
        [area.half * 0.46, hem - 2],
        [area.half * 0.4, open],
        [area.half * 0.34, hem - 2],
      ]
    : undefined;
  return { wrap, slit };
}

const topOfSlit = (body: Body, _garment: Garment, hemY: number) => body.y.crotch + (hemY - body.y.crotch) * 0.25;
const skirtTop = (body: Body, garment: Garment) => topOfSlit(body, garment, skirtHem(body, garment));

function paintRelief(job: ReliefJob, strength: number): Relief {
  const map = new Heights(job.area);
  const { garment, side, upper } = job;
  if (side === 'sleeve') creaseSleeve(map, job);
  else if (upper) creaseTop(map, job);
  else creaseBottom(map, job);
  raiseDetails(map, job);
  const stiff = garment.kind === 'outer' || garment.pattern === 'denim' ? 0.6 : 1;
  map.crumple(0.13 * stiff, side.length);
  seamsOf(job).forEach((line) => map.stitch(line));

  const { own } = job;
  // The rest is scaled by the strength further down; what the photo shows counts in full.
  if (own) map.add(-job.area.half, job.area.bottom, job.area.half, job.area.top, (x, y) => own(x, y) / strength);

  const { width, height, data, cell } = map;
  const canvasOf = (paint: (pixels: Uint8ClampedArray, to: number, i: number, j: number) => void) => {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const pen = canvas.getContext('2d') as CanvasRenderingContext2D;
    const image = pen.createImageData(width, height);
    for (let j = 0; j < height; j++) {
      for (let i = 0; i < width; i++) {
        const to = (j * width + i) * 4;
        paint(image.data, to, i, j);
        image.data[to + 3] = 255;
      }
    }
    pen.putImageData(image, 0, 0);
    return canvas;
  };
  const slope = strength / (2 * cell);
  const normal = new THREE.CanvasTexture(
    canvasOf((pixels, to, i, j) => {
      const at = to / 4;
      const x = (data[at - (i > 0 ? 1 : 0)] - data[at + (i < width - 1 ? 1 : 0)]) * slope;
      const y = (data[at + (j < height - 1 ? width : 0)] - data[at - (j > 0 ? width : 0)]) * slope;
      const size = 127.5 / Math.sqrt(x * x + y * y + 1);
      pixels[to] = 127.5 + x * size;
      pixels[to + 1] = 127.5 + y * size;
      pixels[to + 2] = 127.5 + size;
    }),
  );
  normal.anisotropy = 4;
  const shade = canvasOf((pixels, to) => {
    const grey = 255 * Math.min(1, Math.max(0.78, 0.97 + data[to / 4] * 0.4 * strength));
    pixels[to] = grey;
    pixels[to + 1] = grey;
    pixels[to + 2] = grey;
  });
  return { normal, shade };
}

const known = new Map<string, Relief>();
const MOST = 24;

/** Creases depend on the cut and the body, not on the colour, so trying another colour costs nothing. */
export function reliefOf(job: ReliefJob, strength = 1): Relief {
  const { garment, area, button, tucked, side } = job;
  const { kind, fit, length, sleeve, pattern, buttons, neck, shape } = garment;
  const size = [area.half, area.top, area.bottom, job.body.half.waist, job.body.half.bust].map((value) =>
    value.toFixed(1),
  );
  const cut = [
    kind,
    fit,
    length,
    sleeve,
    neck,
    JSON.stringify(shape),
    pattern === 'denim',
    buttons,
    button,
    tucked,
    side,
    strength,
    job.own ? (garment.photo?.src ?? '') : '',
  ];
  const key = [...cut, ...size].join();
  const found = known.get(key) ?? paintRelief(job, strength);
  known.delete(key);
  known.set(key, found);
  if (known.size > MOST) {
    const [oldest, { normal }] = known.entries().next().value as [string, Relief];
    // Frees the graphics memory; three.js uploads it again if a figure still uses it.
    normal.dispose();
    known.delete(oldest);
  }
  return found;
}
