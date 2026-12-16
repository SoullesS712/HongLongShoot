import type { Body } from '../body';
import { curve } from '../geometry';
import {
  bodiceOf,
  EASE,
  easeOf,
  has,
  hemHalfOf,
  necklineOf,
  shapeOf,
  skirtHem,
  skirtSteps,
  sleeveLine,
  topHem,
  trouserLegs,
  waistOf,
} from '../shapes';
import type { ButtonState, Garment } from '../types';

/*
 * The 3D figure is built from the same centimetres as the 2D one: stacks of rounded rings whose widths come from
 * the 2D outlines, with depth added. Here y points up and z points at the viewer. Nothing in this file needs three.js.
 */

export { curve };

export interface Ring {
  x: number;
  z: number;
  /** Half width and half depth. */
  hw: number;
  hd: number;
  /** Extra depth at the front of the chest. */
  bump: number;
}

export type Section = (y: number) => Ring;

export interface Mesh {
  positions: Float32Array;
  /** Flat garment coordinates in cm, for placing a texture: x across, y up. */
  flat: Float32Array;
  front: number[];
  back: number[];
  /** Directions for shading. Where they are left out, or zero, they follow from the triangles. */
  normals?: Float32Array;
}

export interface Solid {
  section: Section;
  from: number;
  to: number;
  rows: number;
  /** Vertices per ring, a multiple of four. */
  around?: number;
  /** Chest shape: two soft lobes on the body, one smooth front on cloth. */
  cloth: boolean;
  capTop?: boolean;
  capBottom?: boolean;
  /** Relative in and out movement, for folds and pleats. */
  ripple?: (y: number, angle: number) => number;
  /** Forward push in cm, for the face. */
  push?: (y: number, angle: number) => number;
  /** A leg opens into half of the hips: where share is 1 the ring is the right half of this section. */
  half?: { section: Section; share: (y: number) => number };
  /** Neighbours this surface flows into, and how wide the blend is in cm. */
  melt?: { into: Solid[]; reach: number };
  /** Sleeves hang at a slant but are cut straight: middle and half width of the flat pattern. */
  pattern?: { x: number; half: number };
  /** Cloth turned inwards at the hem, so its edge has a thickness. */
  lip?: boolean;
}

const SEGMENTS = 72;
export const SQUARE = 0.92;

export const bell = (distance: number, spread: number) => Math.exp(-((distance / spread) ** 2));

function lobe(angle: number, cloth: boolean): number {
  const away = angle - Math.PI / 2;
  if (cloth) return bell(Math.max(0, Math.abs(away) - 0.6), 0.36);
  return Math.min(1, bell(away - 0.55, 0.36) + bell(away + 0.55, 0.36));
}

/** Point on the surface at a height and an angle, and where that point lies on the flat garment. */
export function pointAt(solid: Solid, y: number, angle: number): { x: number; z: number; flat: number } {
  const ring = solid.section(y);
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const grow = 1 + (solid.ripple?.(y, angle) ?? 0);
  // Slightly squared, closer to a ribcage than an ellipse.
  const across = Math.sign(cos) * Math.abs(cos) ** SQUARE;
  const chest = sin > 0 ? ring.bump * lobe(angle, solid.cloth) : 0;
  const x = ring.x + ring.hw * across * grow;
  const z = ring.z + ring.hd * sin * grow + chest + (solid.push?.(y, angle) ?? 0);
  // Halfway between a straight projection and wrapping round, so a photo neither smears nor bunches at the sides.
  const half = angle <= Math.PI ? angle : Math.PI * 2 - angle;
  const wrapped = cos * 0.5 + (1 - (2 * half) / Math.PI) * 0.5;
  const even = (1 - (2 * half) / Math.PI) * (Math.PI / 2);
  const flat = solid.pattern ? solid.pattern.x + solid.pattern.half * even : ring.x + ring.hw * wrapped;
  if (!solid.half) return { x, z, flat };
  const share = solid.half.share(y);
  const hips = solid.half.section(y);
  const outside = cos > 0 ? share : 0;
  return {
    x: Math.max(0, x) * (1 - share) + hips.hw * across * outside,
    z: z * (1 - share) + (hips.z + hips.hd * sin) * share,
    flat: flat * (1 - share) + hips.hw * wrapped * outside,
  };
}

/** Rough distance in cm from a point to one ring of a solid, negative inside. */
function level(ring: Ring, cloth: boolean, x: number, z: number): number {
  const dx = x - ring.x;
  let dz = z - ring.z;
  if (ring.bump && dz > 0) dz = Math.max(0, dz - ring.bump * lobe(Math.atan2(dz / ring.hd, dx / ring.hw), cloth));
  const reach = Math.sqrt(Math.abs(dx / ring.hw) ** (2 / SQUARE) + (dz / ring.hd) ** 2) || 1e-4;
  return Math.hypot(dx, dz) * (1 - 1 / reach);
}

/** Rough distance in cm from a point to a solid, negative inside. */
export function distance({ section, from, to, cloth }: Solid, x: number, y: number, z: number): number {
  const side = level(section(Math.min(to, Math.max(from, y))), cloth, x, z);
  const beyond = Math.max(0, from - y, y - to);
  return beyond > 0 ? Math.hypot(Math.max(0, side), beyond) : side;
}

export type Vector = [number, number, number];

/** Distance to a surface and the way out of it. */
export interface Probe {
  (x: number, y: number, z: number): { gap: number; out: Vector };
}

/** The same solid with its rings worked out once, every half centimetre. Layered sections are costly to ask. */
export function swift(solid: Solid): Solid {
  const STEP = 0.5;
  const rings = new Map<number, Ring>();
  const ringAt = (slot: number): Ring => {
    const known = rings.get(slot);
    if (known) return known;
    const ring = solid.section(Math.min(solid.to, Math.max(solid.from, slot * STEP)));
    rings.set(slot, ring);
    return ring;
  };
  let last = Number.NaN;
  let found: Ring;
  // Neighbouring points of a mesh share their height, so the latest answer is often asked for again.
  const section = (y: number): Ring => {
    if (y === last) return found;
    const slot = Math.floor(y / STEP);
    const share = y / STEP - slot;
    const a = ringAt(slot);
    const b = ringAt(slot + 1);
    last = y;
    found = {
      x: a.x + (b.x - a.x) * share,
      z: a.z + (b.z - a.z) * share,
      hw: a.hw + (b.hw - a.hw) * share,
      hd: a.hd + (b.hd - a.hd) * share,
      bump: a.bump + (b.bump - a.bump) * share,
    };
    return found;
  };
  return { ...solid, section };
}

/** Measures against a solid many times; give it a swift one. */
export function probe({ section, from, to, cloth }: Solid, open = false): Probe {
  const e = 0.25;
  let last = Number.NaN;
  let rings: [Ring, Ring, Ring];
  return (x, y, z) => {
    if (y !== last) {
      rings = [section(y), section(y + e), section(y - e)];
      last = y;
    }
    const [ring, above, below] = rings;
    const measure = (at: Ring, height: number, px: number, pz: number) => {
      const side = level(at, cloth, px, pz);
      // An open solid goes on straight beyond its ends, like the neck of a shirt.
      const beyond = open ? 0 : Math.max(0, from - height, height - to);
      return beyond > 0 ? Math.hypot(Math.max(0, side), beyond) : side;
    };
    const at = measure(ring, y, x, z);
    const a = (measure(ring, y, x + e, z) - at) / e;
    const b = (measure(above, y + e, x, z) - measure(below, y - e, x, z)) / (2 * e);
    const c = (measure(ring, y, x, z + e) - at) / e;
    const steep = Math.hypot(a, b, c) || 1;
    return { gap: at / steep, out: [a / steep, b / steep, c / steep] };
  };
}

/** Measures against one solid that flows into others. */
export function joined(solid: Solid, open = false): Probe {
  const own = probe(solid, open);
  if (!solid.melt) return own;
  const { into, reach } = solid.melt;
  const others = into.map((other) => probe(swift(other)));
  return (x, y, z) =>
    others.reduce(
      (a, measure) => {
        const b = measure(x, y, z);
        // Deep inside the other one it stays on its own surface, out of sight.
        if (b.gap < a.gap - 0.7) return a;
        const close = Math.max(0, 1 - Math.abs(a.gap - b.gap) / reach);
        const part = a.gap < b.gap ? close / 2 : 1 - close / 2;
        const out = a.out.map((value, k) => value * (1 - part) + b.out[k] * part);
        const length = Math.hypot(...out) || 1;
        return {
          gap: Math.min(a.gap, b.gap) - (close * close * reach) / 4,
          out: out.map((value) => value / length) as Vector,
        };
      },
      own(x, y, z),
    );
}

/** Moves the cloth next to a seam onto one rounded surface, so a sleeve grows out of its shirt. */
function melt(positions: number[], solid: Solid, { into, reach }: NonNullable<Solid['melt']>): Float32Array {
  const normals = new Float32Array(positions.length);
  const own = probe(swift(solid));
  const others = into.map(swift).map((other) => ({ other, measure: probe(other) }));
  for (let at = 0; at < positions.length; at += 3) {
    let point = positions.slice(at, at + 3) as Vector;
    if (others.every(({ other }) => point[1] < other.from - reach || point[1] > other.to + reach)) continue;
    let near = others[0];
    let least = Infinity;
    for (const other of others) {
      const rough = distance(other.other, ...point);
      if (rough < least) [near, least] = [other, rough];
    }
    // Level distances overstate how far a sloping shoulder is, at most about four times.
    if (least > reach * 4) continue;
    const { gap: apart } = near.measure(...point);
    // Cloth well inside the other piece is never seen and stays where it is.
    const share = Math.min(1, Math.max(0, apart + 1.8));
    if (share === 0 || apart > reach) continue;
    let out: Vector = [0, 0, 0];
    let beyond = 0;
    for (let turn = 0; turn < 2; turn++) {
      const [a, b] = [own(...point), near.measure(...point)];
      const close = Math.max(0, 1 - Math.abs(a.gap - b.gap) / reach);
      if (close === 0) break;
      const gap = Math.min(a.gap, b.gap) - (close * close * reach) / 4;
      beyond = Math.max(0, a.gap - b.gap);
      const part = a.gap < b.gap ? close / 2 : 1 - close / 2;
      const mixed = a.out.map((value, k) => value * (1 - part) + b.out[k] * part);
      const length = Math.hypot(...mixed) || 1;
      out = mixed.map((value) => value / length) as Vector;
      point = point.map((value, k) => value - out[k] * gap * share) as Vector;
    }
    // Past the seam it dips under its neighbour, so exactly one of the two shows.
    const dip = Math.min(0.3, beyond * 0.25);
    point.forEach((value, k) => (positions[at + k] = value - out[k] * dip));
    if (share === 1) normals.set(out, at);
  }
  return normals;
}

/** The same solid on the other side of the body. */
export const opposite = (solid: Solid): Solid => ({
  ...solid,
  section: (y) => {
    const ring = solid.section(y);
    return { ...ring, x: -ring.x };
  },
});

/** Turns a solid into triangles, split into front and back halves. */
export function build(solid: Solid): Mesh {
  const { section, from, to, rows, around = SEGMENTS } = solid;
  const positions: number[] = [];
  const flat: number[] = [];
  const front: number[] = [];
  const back: number[] = [];
  const addRow = (y: number, inwards = 0, up = 0) => {
    // Cloth turned in at a flared hem follows the flare.
    const at = Math.max(y, y + up);
    const ring = section(at);
    for (let step = 0; step < around; step++) {
      const point = pointAt(solid, at, (step / around) * Math.PI * 2);
      const keep = inwards ? 1 - inwards / Math.max(1, Math.hypot(point.x - ring.x, point.z - ring.z)) : 1;
      positions.push(ring.x + (point.x - ring.x) * keep, y + up, ring.z + (point.z - ring.z) * keep);
      flat.push(point.flat, y);
    }
  };
  const lip = solid.lip ? 3 : 0;
  if (lip) {
    addRow(from, 0.42, 2.4);
    addRow(from, 0.4, 0.1);
    addRow(from, 0.2, -0.12);
  }
  const heights = Array.from({ length: rows + 1 }, (_, row) => from + ((to - from) * row) / rows);
  heights.forEach((y) => addRow(y));
  const at = (row: number, step: number) => row * around + (step % around);
  for (let row = 0; row < rows + lip; row++) {
    const joined = row >= lip && (solid.half?.share(heights[row - lip]) ?? 0) > 0.999;
    for (let step = 0; step < around; step++) {
      // Nothing to draw on the inside of the seam where the two halves meet.
      if (joined && step >= around / 4 && step < (around * 3) / 4) continue;
      const side = step < around / 2 ? front : back;
      side.push(at(row, step), at(row + 1, step), at(row, step + 1));
      side.push(at(row, step + 1), at(row + 1, step), at(row + 1, step + 1));
    }
  }
  const cap = (row: number, y: number, up: boolean) => {
    const ring = section(y);
    const centre = positions.length / 3;
    positions.push(ring.x, y, ring.z);
    flat.push(solid.pattern?.x ?? ring.x, y);
    for (let step = 0; step < around; step++) {
      const side = step < around / 2 ? front : back;
      if (up) side.push(at(row, step), centre, at(row, step + 1));
      else side.push(at(row, step), at(row, step + 1), centre);
    }
  };
  if (solid.capBottom) cap(0, from, false);
  if (solid.capTop) cap(rows + lip, to, true);
  const normals = solid.melt && melt(positions, solid, solid.melt);
  return { positions: new Float32Array(positions), flat: new Float32Array(flat), front, back, normals };
}

export type Key = { y: number } & Partial<Ring>;

/** Section through the given rings; a value left out is filled in from its neighbours. */
function sectionOf(keys: Key[]): Section {
  const track = (name: keyof Ring) => {
    const points = keys
      .filter((key) => key[name] !== undefined)
      .map((key): [number, number] => [key.y, key[name] as number]);
    if (points.length === 0) return () => 0;
    return points.length === 1 ? () => points[0][1] : curve(points);
  };
  const [x, z, hw, hd, bump] = (['x', 'z', 'hw', 'hd', 'bump'] as const).map(track);
  return (y) => ({ x: x(y), z: z(y), hw: hw(y), hd: hd(y), bump: bump(y) });
}

/* Body */

export function torsoSection(body: Body): Section {
  const { half, height: h } = body;
  const female = body.figure === 'f';
  const y = (name: keyof Body['y']) => -body.y[name];
  const bump = female ? h * 0.017 : h * 0.006;
  const outline = sectionOf([
    { y: y('crotch') - 5, hw: half.hip * 0.9, hd: half.hip * 0.54, z: -1 },
    { y: y('crotch'), hw: half.hip * 0.97, hd: half.hip * 0.58, z: -1.1 },
    { y: y('hip'), hw: half.hip, hd: half.hip * 0.68, z: -1.2 },
    {
      y: (y('hip') + y('waist')) / 2,
      hw: (half.hip + half.waist) / 2 + 0.8,
      hd: half.hip * 0.33 + half.waist * 0.36,
      z: -0.6,
    },
    { y: y('waist'), hw: half.waist, hd: half.waist * 0.75, z: 0.4 },
    {
      y: (y('bust') + y('waist')) / 2,
      hw: (half.bust + half.waist) / 2,
      hd: half.bust * 0.34 + half.waist * 0.36,
      z: 0,
    },
    { y: y('bust'), hw: half.bust, hd: half.bust * 0.69, z: 0 },
    { y: y('bust') + h * 0.035, hw: half.bust * 1.02, hd: half.bust * 0.66, z: -0.5 },
    { y: y('shoulder') - 1.5, hw: half.shoulder * 0.82, hd: half.shoulder * 0.38, z: -1.8 },
    { y: y('shoulder') + h * 0.009, hw: half.shoulder * 0.52, hd: half.neck * 1.2, z: -1.7 },
    { y: y('neck'), hw: half.neck * 1.1, hd: half.neck * 1.12, z: -1.3 },
    { y: y('chin'), hw: half.neck * 0.96, hd: half.neck, z: -0.3 },
    { y: y('chin') + 5, hw: half.neck * 0.9, hd: half.neck * 0.9, z: 0 },
  ]);
  const centre = y('bust') + (female ? 0 : h * 0.018);
  return (at) => ({ ...outline(at), bump: bump * bell(at - centre, h * 0.036) });
}

/** Collarbones, chest, the line of the spine and the shoulder blades. Never more than clothes leave room for. */
function torsoDetail(body: Body): Solid['push'] {
  const shoulder = -body.y.shoulder;
  const notch = -body.y.neck - body.height * 0.014;
  const bust = -body.y.bust;
  const size = body.height / 165;
  const male = body.figure === 'm';
  return (y, angle) => {
    const turn = angle < -Math.PI / 2 ? angle + Math.PI * 2 : angle;
    const ahead = turn - Math.PI / 2;
    const behind = turn - Math.PI * 1.5;
    const side = Math.abs(ahead);
    const bone = shoulder - 0.4 + side * 1.9;
    const across = Math.min(1, Math.max(0, (side - 0.12) / 0.15)) * bell(Math.max(0, side - 0.8), 0.2);
    return (
      (0.22 * across * bell(y - bone, 1) - 0.2 * across * bell(y - bone - 1.9, 1.1)) * size -
      0.4 * size * bell(ahead, 0.2) * bell(y - notch, 1.6) -
      // Between and under the chest muscles
      (male ? 0.3 : 0.1) * size * bell(ahead, 0.14) * bell(y - bust - 1, 5) -
      (male ? 0.25 : 0) * size * bell(side - 0.55, 0.45) * bell(y - bust + 4.5, 1.6) -
      0.5 * size * bell(behind, 0.16) * bell(y - bust, 14) +
      0.25 * size * bell(Math.abs(behind) - 0.55, 0.25) * bell(y - bust - 5, 5)
    );
  };
}

export const torsoSolid = (body: Body): Solid => ({
  section: torsoSection(body),
  // Reaches into the waistband, so no gap shows under a cropped top.
  from: -body.y.waist - 2.5,
  to: -body.y.chin + 5,
  rows: 84,
  cloth: false,
  push: torsoDetail(body),
});

/** One leg with its foot; the other is mirrored. */
export function legSection(body: Body): Section {
  const { leg, height: h } = body;
  const [thigh, mid, knee, calf, ankle] = leg;
  const size = h / 165;
  const out = ankle.x + 0.7 * size;
  return sectionOf([
    { y: 0, x: out, z: 4 * size, hw: 3.4 * size, hd: 10 * size },
    { y: 1 * size, x: out, z: 4 * size, hw: 4 * size, hd: 11 * size },
    { y: 2.4 * size, x: out, z: 3.6 * size, hw: 3.9 * size, hd: 10.4 * size },
    { y: 4 * size, x: out - 0.1, z: 2.4 * size, hw: 3.5 * size, hd: 8.6 * size },
    { y: 5.8 * size, x: ankle.x + 0.3 * size, z: 0.5 * size, hw: 3.1 * size, hd: 6.2 * size },
    { y: -ankle.y + 0.6, x: ankle.x, z: -1.2, hw: ankle.w, hd: ankle.w * 1.3 },
    { y: (-ankle.y * 2 - calf.y) / 3, x: (ankle.x * 2 + calf.x) / 3, z: -1.5, hw: ankle.w * 1.03, hd: ankle.w * 1.22 },
    { y: -calf.y, x: calf.x, z: -2, hw: calf.w, hd: calf.w * 1.12 },
    { y: -knee.y - 4 * size, x: (knee.x + calf.x) / 2, z: -1, hw: knee.w * 0.95, hd: knee.w * 1.02 },
    { y: -knee.y, x: knee.x, z: 0.1, hw: knee.w, hd: knee.w * 1.06 },
    { y: -mid.y, x: mid.x, z: 0, hw: mid.w, hd: mid.w * 1.1 },
    { y: -thigh.y, x: thigh.x, z: -1, hw: thigh.w, hd: thigh.w * 1.1 },
    { y: -body.y.hip + 3, x: thigh.x - 0.3, z: -1.2, hw: thigh.w * 0.9, hd: thigh.w * 1.1 },
  ]);
}

/** Legs grow out of the hips over this stretch around the crotch. */
const split = (body: Body) =>
  curve([
    [-body.y.crotch - 13, 0],
    [-body.y.crotch + 3, 1],
  ]);

export const legSolid = (body: Body): Solid => ({
  section: legSection(body),
  half: { section: torsoSection(body), share: split(body) },
  from: 0,
  to: -body.y.waist,
  rows: 76,
  cloth: false,
  capBottom: true,
  // Kneecap
  push: (y, angle) => 0.45 * bell(y + body.y.knee, 2.8) * bell(angle - Math.PI / 2, 0.6),
});

interface ArmKey extends Key {
  y: number;
  x: number;
  z: number;
  hw: number;
  hd: number;
}

/** Arm rings from the shoulder joint down. Arms hang almost straight, so level rings follow them well. */
function armKeys(body: Body): ArmKey[] {
  const depth = [-1.7, -1.6, -1, 0.5, 2.4];
  // Seen from the front and from the side: full at the shoulder, a wrist that is flat from the front.
  const wide = [1, 1, 0.94, 1.04, 0.86];
  const deep = [1.2, 1.16, 1, 1.14, 1.16];
  return body.arm.map((point, i) => ({
    y: -point.y,
    x: point.x,
    z: depth[i],
    hw: point.w * wide[i],
    hd: point.w * deep[i],
  }));
}

/** Hand size against an average woman's. */
export const handScale = (body: Body) => (body.height / 165) * (body.figure === 'f' ? 0.96 : 1.06);

/** Centre of the right wrist. */
export function wristOf(body: Body): { x: number; y: number; z: number } {
  const keys = armKeys(body);
  const { x, y, z } = keys[keys.length - 1];
  return { x, y, z };
}

/** Height of the shoulder above its joint, as a share of the arm width. */
const DOME = 0.72;
/** A bare shoulder is fuller than a sleeve head, which hangs from it. */
const ROUND = 0.94;
/** It also starts to round off further down. */
const BELOW = 0.9;

/** Rounds off the top of an arm or sleeve above its joint, leaning towards the neck like a shoulder. */
function dome(joint: ArmKey, section: Section, high = DOME, below = 0): Section {
  return (y) => {
    const ring = section(Math.min(y, joint.y));
    const rise = Math.max(0, y - joint.y + joint.hw * below) / (joint.hw * (high + below));
    const scale = Math.sqrt(Math.max(0.0004, 1 - rise * rise));
    return { ...ring, x: ring.x - (1 - scale) * joint.hw * 0.95, hw: ring.hw * scale, hd: ring.hd * scale };
  };
}

/** Arm down to the wrist, or further when rings for a hand are given. */
export function armRings(body: Body, hand: Key[] = []): Solid {
  const keys = armKeys(body);
  const [joint] = keys;
  return {
    section: dome(joint, sectionOf([...keys, ...hand]), ROUND, BELOW),
    from: Math.min(...keys.map(({ y }) => y), ...hand.map(({ y }) => y)),
    to: joint.y + joint.hw * ROUND,
    rows: 40,
    cloth: false,
  };
}

/* Clothes */

/** Rows of a mesh ask for the same heights again and again, and layered sections are nested. */
function remember(section: Section): Section {
  const known = new Map<number, Ring>();
  return (y) => {
    const found = known.get(y);
    if (found) return found;
    const ring = section(y);
    known.set(y, ring);
    return ring;
  };
}

/** How far folds move the cloth at this height, as a share of its size. */
export function swell(ripple: Solid['ripple'], y: number): number {
  if (!ripple) return 0;
  let most = 0;
  for (let step = 0; step < SEGMENTS; step++) {
    most = Math.max(most, Math.abs(ripple(y, (step / SEGMENTS) * Math.PI * 2)));
  }
  return most;
}

/** Ruffles stand out towards their lower edge; quilting bulges between its seams. */
function layered(garment: Garment, top: number, hem: number): (y: number) => number {
  const { tiers = 0 } = shapeOf(garment);
  const quilt = has(garment, 'quilt');
  return (y) => {
    const down = ((top - y) / (top - hem)) * tiers;
    const ruffle = tiers && y < top ? 0.015 + 0.085 * (Math.max(0, down) % 1) ** 0.8 : 0;
    return ruffle + (quilt ? 0.045 * Math.sqrt(Math.abs(Math.sin((y * Math.PI) / QUILT))) : 0);
  };
}

/** Distance between the seams of a padded jacket, in cm. */
export const QUILT = 8;

/** Pushes a garment outside what is worn beneath it, even where its own folds dip inwards. */
function over(own: Section, under: Section, gap: number, depth: number, ripple?: Solid['ripple']): Section {
  return remember((y) => {
    const below = under(y);
    const ring = own(y);
    const dip = 1 - swell(ripple, y);
    const hw = Math.max(ring.hw, (below.hw + gap) / dip);
    // Cloth keeps the depth of the body under it, plus the same extra room it has at the sides.
    const hd = Math.max((below.hd + gap) / dip, below.hd + (hw - below.hw) * depth);
    return { x: below.x, z: below.z, hw, hd, bump: Math.max(ring.bump, below.bump) };
  });
}

/** The same shape, moved out only where it would touch what is beneath it. */
function outside(own: Section, under: Section, gap: number, ripple: Solid['ripple']): Section {
  return remember((y) => {
    const [ring, below, dip] = [own(y), under(y), 1 - swell(ripple, y)];
    return {
      ...ring,
      hw: Math.max(ring.hw, (below.hw + gap) / dip),
      hd: Math.max(ring.hd, (below.hd + gap) / dip),
      bump: Math.max(ring.bump, below.bump),
    };
  });
}

/** What the next layer has to clear: a worn piece with its folds, fading out beyond its edges so nothing has a step. */
export function worn(base: Section, layer: Pick<Solid, 'section' | 'from' | 'to' | 'ripple'>): Section {
  const { section, from, to, ripple } = layer;
  const fade = 6;
  return remember((y) => {
    const below = base(y);
    const share = Math.min(1, Math.max(0, Math.min((y - from) / fade + 1, (to - y) / fade + 1)));
    if (share === 0) return below;
    const at = Math.min(to, Math.max(from, y));
    const ring = section(at);
    const folds = 1 + swell(ripple, at);
    const mix = (size: number, inside: number) => inside + Math.max(0, size - inside) * share;
    return {
      x: below.x,
      z: below.z,
      hw: mix(ring.hw * folds, below.hw),
      // Trouser legs are not centred on the torso.
      hd: mix(ring.hd * folds + Math.abs(ring.z - below.z), below.hd),
      bump: mix(ring.bump, below.bump),
    };
  });
}

/** One rounded shape around both trouser legs, for a long top to hang over. */
export function legsEnvelope(leg: Solid): Pick<Solid, 'section' | 'from' | 'to'> {
  const { half } = leg;
  if (!half) return leg;
  const section = (y: number): Ring => {
    const hips = half.section(y);
    if (half.share(y) > 0.999) return hips;
    const points = Array.from({ length: SEGMENTS }, (_, i) => pointAt(leg, y, (i / SEGMENTS) * Math.PI * 2));
    const hw = Math.max(...points.map((point) => point.x)) * 1.015;
    const hd = Math.max(
      ...points.map(({ x, z }) => Math.abs(z - hips.z) / Math.sqrt(1 - Math.abs(x / hw) ** (2 / SQUARE))),
    );
    return { x: 0, z: hips.z, hw, hd, bump: 0 };
  };
  return { section, from: leg.from, to: leg.to };
}

/** Cloth bridges hollows such as a tight waistband instead of following them. Never tighter than what it covers. */
function drape(under: Section, below: number, reach = 7): Section {
  const known = new Map<string, Ring>();
  const cached = (key: string, make: () => Ring): Ring => {
    const ring = known.get(key) ?? make();
    known.set(key, ring);
    return ring;
  };
  const widest = (centre: number, size: number) =>
    cached(`${centre}/${size}`, () => {
      const ring = { ...under(centre) };
      for (let at = centre - size; at <= centre + size; at++) {
        const other = under(at);
        ring.hw = Math.max(ring.hw, other.hw);
        ring.hd = Math.max(ring.hd, other.hd);
      }
      return ring;
    });
  // Worked out at whole centimetres and blended in between, so the cloth has no steps.
  const smooth = (middle: number) =>
    cached(`${middle}`, () => {
      const size = Math.round(Math.min(reach, Math.max(0, (below - middle) / 2)));
      const ring = { ...under(middle), hw: 0, hd: 0 };
      for (let at = middle - size; at <= middle + size; at++) {
        const wide = widest(at, size);
        ring.hw += wide.hw / (size * 2 + 1);
        ring.hd += wide.hd / (size * 2 + 1);
      }
      return ring;
    });
  return (y) => {
    const ring = under(y);
    if (y >= below) return ring;
    const low = Math.floor(y);
    const [a, b, share] = [smooth(low), smooth(low + 1), y - low];
    return {
      ...ring,
      hw: Math.max(ring.hw, a.hw + (b.hw - a.hw) * share),
      hd: Math.max(ring.hd, a.hd + (b.hd - a.hd) * share),
    };
  };
}

/** Takes the kinks out of cloth where one rule for its width takes over from another. */
function even(section: Section, from: number, to: number): Section {
  const WEIGHTS = [1, 3, 4, 3, 1];
  const known = remember(section);
  return remember((y) => {
    const ring = known(y);
    const share = Math.min(1, Math.max(0, (to - y) / 3), Math.max(0, (y - from) / 4));
    if (share === 0) return ring;
    const mean = { ...ring, hw: 0, hd: 0, bump: 0 };
    WEIGHTS.forEach((weight, i) => {
      const near = known(Math.min(to, Math.max(from, Math.round((y + (i - 2) * 2.2 * share) * 4) / 4)));
      mean.hw += (near.hw * weight) / 12;
      mean.hd += (near.hd * weight) / 12;
      mean.bump += (near.bump * weight) / 12;
    });
    return mean;
  });
}

export interface TopOptions {
  button: ButtonState;
  tucked: boolean;
  under: Section;
  gap: number;
}

export function topSolid(body: Body, garment: Garment, { button, tucked, under, gap }: TopOptions): Solid {
  const { half, height: h } = body;
  const y = (name: keyof Body['y']) => -body.y[name];
  const ease = easeOf(garment);
  const dress = garment.kind === 'dress';
  const hem = -topHem(body, garment, tucked);
  const neck = necklineOf(body, garment, button);
  const top = y('neck') - h * 0.006;
  const waist = waistOf(body, garment);
  const bust = half.bust + ease;
  const swing = { slim: 0.15, regular: 0.45, loose: 0.8 }[garment.fit];
  const bustBump = under(y('bust')).bump;

  const keys: Key[] = [
    // Wide necklines are cut out of a shape that follows the shoulder up to the neck.
    { y: top, hw: Math.min(neck.x, half.neck + 1.8) },
    { y: y('shoulder') + h * 0.009, hw: half.shoulder * 0.52 + 0.7 },
    { y: y('shoulder') - 1.5, hw: half.shoulder * 0.82 + 0.8 },
    { y: y('bust') + h * 0.03, hw: bust },
    { y: y('bust'), hw: bust, bump: bustBump },
  ];
  if (!dress) keys.push({ y: y('waist') + (tucked ? 6 : 0), hw: waist, bump: bustBump * swing });
  if (dress) {
    const down = [...bodiceOf(body, garment, -hem), ...skirtSteps(body, garment, -hem)];
    keys.push(...down.map(([at, hw]) => ({ y: -at, hw, bump: 0 })));
  } else if (tucked) {
    const band = half.waist + 0.5;
    keys.push({ y: y('waist') + 0.5, hw: band, bump: 0 }, { y: hem, hw: band, bump: 0 });
  } else {
    const hw = hemHalfOf(body, garment, -hem);
    // Ribbing draws the cloth in, which blouses above it.
    if (has(garment, 'rib')) keys.push({ y: hem + 5.5, hw: hw + 2.4 });
    keys.push({ y: hem, hw, bump: bustBump * swing * 0.8 });
  }
  const loose = { slim: 0.004, regular: 0.009, loose: 0.016 }[garment.fit];
  const calm = curve([
    [hem, tucked ? 0 : 1],
    [y('waist') + (tucked ? 1 : 0), tucked ? 0 : 1],
    [y('waist') + 7, 1],
    [y('bust'), 0.25],
    [top, 0],
  ]);
  const { folds, tiers, raise = 0 } = shapeOf(garment);
  const [count, depth] = folds ?? [12, garment.fit === 'slim' ? 0.008 : 0.035];
  const seam = y('waist') + (raise > 0 ? (y('bust') - y('waist')) * raise : (y('waist') - y('hip')) * raise);
  const flow =
    (dress || folds) && hem < seam - 1
      ? curve([
          [hem, depth],
          [seam, 0],
        ])
      : () => 0;
  const stacked = layered(garment, dress && raise === 0 ? top - h * 0.1 : seam, hem);
  const ripple = (at: number, angle: number) =>
    loose * calm(at) * Math.sin(angle * 5 + at * 0.16) +
    flow(at) * (at < seam ? Math.cos(angle * count) : 0) +
    stacked(at);
  // A fitted waist follows the body instead of hanging across it.
  const snug = Math.round(7 - 5 * (shapeOf(garment).waist ?? 0));
  const own = over(
    sectionOf(keys),
    tucked ? under : drape(dress ? hanging(under, body) : under, y('bust'), snug),
    gap,
    dress ? 1 : 0.85,
    ripple,
  );
  return {
    // Smoothing may draw the cloth in a little, but never into what is worn beneath it.
    section: tucked ? own : outside(even(own, hem, y('bust') + 4), under, gap * 0.8, ripple),
    from: hem,
    to: top,
    rows: tiers || has(garment, 'quilt') ? 132 : 72,
    cloth: true,
    lip: !tucked,
    ripple,
  };
}

/** What sleeveless cloth has to clear around the shoulder. */
export function roomyArm(body: Body): Solid {
  const arm = armRings(body);
  return {
    ...arm,
    section: (y) => {
      const ring = arm.section(y);
      return { ...ring, hw: ring.hw + 0.35, hd: ring.hd + 0.35 };
    },
  };
}

/** `below` is the sleeve of the layer underneath, if it has one. */
export function sleeveSolid(body: Body, garment: Garment, extra: number, below?: Solid): Solid | undefined {
  if (garment.sleeve === 'none') return undefined;
  const long = garment.sleeve === 'long';
  const ease = EASE[garment.fit] * 0.55 + extra;
  const [, , elbow] = body.arm;
  const line = sleeveLine(body, garment);
  const { arm: rooms } = shapeOf(garment);
  const ribbed = long && !rooms && has(garment, 'rib');
  const arm = sectionOf(armKeys(body));
  const keys = line.map((point, i) => {
    const ring = arm(-point.y);
    const last = i === line.length - 1;
    const own = ease * (i === 0 ? 0.55 : 1) + (last && !long && !rooms ? 0.6 : 0);
    const room = (ribbed && last ? 0.5 : own) + point.room;
    return { y: -point.y, x: ring.x, z: ring.z, hw: ring.hw + room, hd: ring.hd + room, bump: 0 };
  });
  const end = keys[keys.length - 1].y;
  const folds = garment.fit === 'slim' ? 0.012 : 0.028;
  if (ribbed) keys.splice(-1, 0, { ...keys[keys.length - 2], y: end + 5, hw: keys[keys.length - 2].hw * 0.94 });
  const gathered = rooms ? 0.035 * Math.min(1, Math.max(...rooms.map(([, room]) => room)) / 4) : 0;
  const stacked = has(garment, 'quilt') ? layered(garment, 0, -1) : () => 0;
  const ripple = (y: number, angle: number) =>
    (long ? folds * bell(y + elbow.y, 12) * Math.sin(y * 0.95 + Math.cos(angle) * 1.6) : 0) +
    gathered * Math.cos(angle * 9) +
    stacked(y);
  const own = sectionOf(keys);
  const section = below ? over(own, worn(own, below), 0.7, 1, ripple) : own;
  const joint = { ...keys[0], ...section(keys[0].y) };
  return {
    section: dome(joint, section),
    from: end,
    to: joint.y + joint.hw * DOME,
    rows: has(garment, 'quilt') ? 96 : long ? 60 : 30,
    cloth: true,
    capTop: true,
    pattern: { x: joint.x, half: joint.hw },
    lip: true,
    ripple,
  };
}

export function skirtSolid(body: Body, garment: Garment, under: Section): Solid {
  const { half } = body;
  const top = -body.y.waist - 0.6;
  const hem = -skirtHem(body, garment);
  const ease = EASE[garment.fit] * 0.6 + 0.3;
  const section = sectionOf([
    { y: top, hw: half.waist + 0.9 },
    { y: (top - body.y.hip) / 2, hw: (half.waist + half.hip + ease) / 2 + 1 },
    { y: -body.y.hip, hw: half.hip + ease },
    ...skirtSteps(body, garment, -hem).map(([at, hw]) => ({ y: -at, hw })),
  ]);
  const { folds, tiers } = shapeOf(garment);
  const pleats = folds?.[0] ?? { slim: 0, regular: 8, loose: 24 }[garment.fit];
  const deep = folds?.[1] ?? { slim: 0, regular: 0.035, loose: 0.032 }[garment.fit];
  const stacked = layered(garment, top, hem);
  const open = curve([
    [hem, 1],
    [-body.y.hip, 0.35],
    [top, 0],
  ]);
  const ripple = (y: number, angle: number) => deep * open(y) * Math.cos(angle * pleats) + stacked(y);
  return {
    section: over(section, hanging(under, body), 0.9, 1.05, ripple),
    from: hem,
    to: top,
    rows: tiers ? 120 : 64,
    cloth: true,
    lip: true,
    ripple,
  };
}

/** Below the hips a skirt no longer follows the torso, which ends there, but the thighs still stand out in front. */
function hanging(under: Section, body: Body): Section {
  const hip = -body.y.hip;
  const legs = legsEnvelope(legSolid(body)).section;
  return remember((y) => {
    const ring = under(Math.max(y, hip));
    const share = Math.min(1, Math.max(0, (hip - y) / 4));
    if (share === 0 || y < -body.y.ankle) return ring;
    const leg = legs(y);
    return { ...ring, hd: Math.max(ring.hd, ring.hd + (leg.hd + Math.abs(leg.z - ring.z) - ring.hd) * share) };
  });
}

/** One leg of the trousers with its half of the seat, joined to the other at the centre seam. */
export function trouserSolid(body: Body, garment: Garment, under: Section): Solid {
  const { half } = body;
  const top = -body.y.waist - 0.6;
  const crotch = -body.y.crotch - 1;
  const ease = EASE[garment.fit] * 0.6 + 0.3;
  const wide = shapeOf(garment).leg?.[0][1] ?? 0;
  const seat = sectionOf([
    { y: top, hw: half.waist + 0.9 },
    { y: (top - body.y.hip) / 2, hw: (half.waist + half.hip + Math.min(ease, 1.7)) / 2 + 0.6 },
    // Wide legs open up below the hips instead of standing away from them.
    { y: -body.y.hip, hw: half.hip + Math.max(Math.min(ease, 1.7), wide * 0.6) },
    { y: crotch, hw: half.hip + Math.max(Math.min(ease, 2.1), wide * 1.2) },
  ]);
  const { hemY, legs } = trouserLegs(body, garment);
  const leg = legSection(body);
  const thigh = leg(crotch);
  const hip = leg(-body.y.hip);
  const keys: Key[] = [
    { y: -body.y.hip + 2, x: hip.x, z: hip.z, hw: hip.hw + Math.min(ease, 1.7) * 0.6, hd: hip.hd + ease * 0.8 },
    {
      y: crotch,
      x: thigh.x + Math.max(Math.min(ease, 2) * 0.4, wide * 0.32),
      z: thigh.z,
      hw: thigh.hw + Math.max(Math.min(ease, 2) * 0.75, wide * 0.9),
      hd: thigh.hd + ease * 1.1,
    },
    ...legs.map((point) => {
      const ring = leg(Math.max(-point.y, body.height * 0.05));
      return { y: -point.y, x: point.x, z: ring.z * 0.6, hw: point.w, hd: Math.max(ring.hd + 0.6, point.w * 1.06) };
    }),
  ];
  const fold = { slim: 0.008, regular: 0.014, loose: 0.028 }[garment.fit];
  const hips = over(seat, under, 0.8, 1);
  return {
    section: sectionOf(keys),
    half: { section: (y) => hips(Math.max(y, crotch)), share: split(body) },
    from: -hemY,
    to: top,
    rows: 76,
    cloth: true,
    lip: true,
    ripple: (y, angle) => fold * Math.sin(angle * 4 + y * 0.12) * Math.min(1, Math.max(0, -body.y.hip - y) / 40),
  };
}
