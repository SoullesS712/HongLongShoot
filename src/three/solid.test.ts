import { describe, expect, it } from 'vitest';
import { buildBody } from '../body';
import { GROUPS, PALETTE, STYLES, cutsFor, garmentsOf } from '../catalog';
import { applyGrade, hexToRgb } from '../color';
import { DEFAULT_PROFILE, LIGHTS, SAMPLES, SCENES, slotOf } from '../data';
import { matchSets } from '../match';
import { layersOf } from '../outfit';
import { drawBottom, drawTop } from '../shapes';
import type { Figure, Fit, Garment, Wearing } from '../types';
import { assemble, cutOf, type Piece } from './assemble';
import { balanced, RIGS } from './lights';
import { mannequin } from './mannequin';
import {
  armRings,
  build,
  curve,
  distance,
  legSolid,
  pointAt,
  probe,
  skirtSolid,
  sleeveSolid,
  swell,
  swift,
  topSolid,
  torsoSection,
  torsoSolid,
  trouserSolid,
  type Section,
  type Solid,
} from './solid';
import { trimsOf } from './trims';

const SIZES: [Figure, number, number][] = [
  ['f', 162, 54],
  ['m', 175, 70],
  ['f', 140, 35],
  ['f', 150, 95],
  ['m', 205, 160],
  ['m', 190, 60],
];
const bodyOf = ([figure, height, weight]: (typeof SIZES)[number]) =>
  buildBody({ ...DEFAULT_PROFILE, figure, height, weight });

const clean = (solid: Solid) => build(solid).positions.every(Number.isFinite);

/** Smallest gap between cloth and body over a range, counting folds. */
function slack(solid: Solid, body: Section, from: number, to: number): number {
  let least = Infinity;
  for (let y = from; y <= to; y += 1) {
    const outside = solid.section(y);
    const inside = body(y);
    least = Math.min(
      least,
      outside.hw * 0.985 - inside.hw,
      outside.hd * 0.985 - inside.hd,
      outside.bump - inside.bump + 0.01,
    );
  }
  return least;
}

/** Long checks stop for a moment now and then, or the test runner takes them for stuck. */
const breathe = () => new Promise((resolve) => setTimeout(resolve));

const of = (slot: string) => SAMPLES.filter((garment) => slotOf(garment) === slot);

describe('3D shapes', () => {
  it('passes through its points without overshooting', () => {
    const at = curve([
      [0, 1],
      [10, 5],
      [20, 5],
      [30, 2],
    ]);
    expect(at(10)).toBeCloseTo(5);
    for (let y = 0; y <= 30; y += 0.5) {
      expect(at(y)).toBeLessThanOrEqual(5.0001);
      expect(at(y)).toBeGreaterThanOrEqual(0.9999);
    }
  });

  it('builds the body at every size', () => {
    for (const size of SIZES) {
      const body = bodyOf(size);
      for (const solid of [torsoSolid(body), legSolid(body), armRings(body)]) expect(clean(solid)).toBe(true);
      for (const { mesh } of [...mannequin(body, { hem: 40 }), ...mannequin(body, { hem: 10, sleeve: 100 })]) {
        expect(mesh.positions.length).toBeGreaterThan(300);
        expect(mesh.positions.every(Number.isFinite)).toBe(true);
      }
    }
  });

  it('draws a skin whose triangles face outwards, as tall as the person', () => {
    const body = bodyOf(SIZES[1]);
    const heights: number[] = [];
    for (const { mesh } of mannequin(body, { hem: 10, sleeve: 100 })) {
      const { positions, front } = mesh;
      const normals = mesh.normals as Float32Array;
      let wrong = 0;
      for (let i = 0; i < front.length; i += 3) {
        const [a, b, c] = [0, 1, 2].map((k) => positions.subarray(front[i + k] * 3, front[i + k] * 3 + 3));
        const [u, v] = [b, c].map((corner) => corner.map((value, k) => value - a[k]));
        const face = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
        const out = normals.subarray(front[i] * 3, front[i] * 3 + 3);
        if (face[0] * out[0] + face[1] * out[1] + face[2] * out[2] < 0) wrong += 1;
      }
      expect(wrong / (front.length / 3)).toBeLessThan(0.02);
      heights.push(...positions.filter((_, i) => i % 3 === 1));
    }
    expect(heights.reduce((a, b) => Math.max(a, b)) - heights.reduce((a, b) => Math.min(a, b))).toBeCloseTo(175, -1);
  });

  it('keeps every garment outside the body', () => {
    for (const size of SIZES) {
      const body = bodyOf(size);
      const bare = torsoSection(body);
      for (const garment of SAMPLES) {
        const slot = slotOf(garment);
        if (slot !== 'bottom') {
          for (const tucked of [false, true]) {
            const solid = topSolid(body, garment, { button: 'closed', tucked, under: bare, gap: 0.7 });
            expect(clean(solid)).toBe(true);
            const from = Math.max(solid.from, -body.y.crotch);
            expect(slack(solid, bare, from, solid.to), `${garment.id} ${size}`).toBeGreaterThan(0);
            const sleeve = sleeveSolid(body, garment, 0.5);
            if (!sleeve) continue;
            expect(clean(sleeve)).toBe(true);
            const arm = armRings(body);
            expect(pokes(arm, sleeve, sleeve.from, sleeve.from + 5), `${garment.id} ${size}`).toBeLessThan(0);
          }
        } else if (garment.kind === 'skirt') {
          const solid = skirtSolid(body, garment, bare);
          expect(clean(solid)).toBe(true);
          expect(slack(solid, bare, -body.y.hip, solid.to), `${garment.id} ${size}`).toBeGreaterThan(0);
        } else {
          const leg = trouserSolid(body, garment, bare);
          const seat = { ...leg, section: leg.half?.section as Section };
          expect(clean(leg)).toBe(true);
          expect(slack(seat, bare, -body.y.crotch, seat.to), `${garment.id} ${size}`).toBeGreaterThan(0);
        }
      }
    }
  });
});

/** How far, in cm, the inner piece comes out of the outer one. Negative means it stays inside. */
function pokes(inner: Solid, outer: Solid, from: number, to: number): number {
  const flat =
    (solid: Solid): Section =>
    (y) => ({ ...solid.section(y), bump: 0 });
  const inside: Solid = { ...inner, section: flat(inner) };
  let worst = -Infinity;
  for (let y = Math.max(inner.from, from); y <= Math.min(inner.to, to); y += 2.5) {
    const ring = outer.section(y);
    const dip = 1 - swell(outer.ripple, y);
    const tight: Solid = { ...outer, section: () => ({ ...ring, hw: ring.hw * dip, hd: ring.hd * dip }) };
    worst = Math.max(worst, inner.section(y).bump - ring.bump - 0.01);
    for (let step = 0; step < 24; step++) {
      const { x, z } = pointAt(inside, y, (step / 24) * Math.PI * 2);
      worst = Math.max(worst, distance(tight, x, y, z));
    }
  }
  return worst;
}

function worstOverlap(pieces: Piece[], hip: number): number {
  let worst = -Infinity;
  pieces.forEach((outer, i) => {
    for (const inner of pieces.slice(0, i)) {
      const seat = outer.trunk.half && { ...outer.trunk, section: outer.trunk.half.section, ripple: undefined };
      const trunk = swift(seat ?? outer.trunk);
      const collar = outer.upper ? (inner.trims?.cloth.flatMap(({ mesh }) => [...mesh.positions]) ?? []) : [];
      for (let at = 0; at < collar.length; at += 3) {
        if (collar[at + 1] > trunk.to) continue;
        const depth = collar[at + 2] - (collar[at + 2] > 0 ? trunk.section(collar[at + 1]).bump : 0);
        worst = Math.max(worst, distance(trunk, collar[at], collar[at + 1], depth));
      }
      worst = Math.max(worst, pokes(inner.trunk, trunk, seat ? hip : trunk.from, trunk.to));
      if (inner.sleeve && outer.sleeve) {
        // The last bit of the shoulder is buried in the trunk.
        const top = inner.sleeve.to - 2.5;
        worst = Math.max(worst, pokes(inner.sleeve, outer.sleeve, outer.sleeve.from, top));
      }
    }
  });
  return worst;
}

describe('wearing several pieces', () => {
  const fits: Fit[] = ['slim', 'regular', 'loose'];
  const cuts = (garments: Garment[]) => garments.flatMap((garment) => fits.map((fit) => ({ ...garment, fit })));
  const outers = [undefined, ...cuts(of('outer').slice(0, 1)), { ...of('outer')[0], sleeve: 'short' as const }];

  it('never lets an inner piece through an outer one', async () => {
    const problems: string[] = [];
    const check = (wearing: Wearing, size: (typeof SIZES)[number], plain = true) => {
      const body = bodyOf(size);
      for (const button of ['closed', 'open'] as const) {
        for (const tuck of wearing.bottom && button === 'closed' ? [true, false] : [false]) {
          const overlap = worstOverlap(assemble(body, layersOf(wearing, button, tuck), plain), -body.y.hip);
          if (overlap <= 0) continue;
          const names = Object.values(wearing).map((garment) => garment && `${garment.id}/${garment.fit}`);
          problems.push(`${names.join(' + ')} ${button} tuck=${tuck} ${size}: ${overlap.toFixed(2)} cm`);
        }
      }
    };
    for (const size of [SIZES[0], SIZES[1], SIZES[3], SIZES[5]]) {
      for (const outer of outers) {
        await breathe();
        for (const top of cuts(of('top'))) {
          for (const bottom of of('bottom')) check({ top, bottom, outer }, size);
          // Collars only meet the jacket, so one pair of trousers is enough.
          if (outer) check({ top, bottom: of('bottom')[0], outer }, size, false);
        }
        for (const dress of cuts(of('dress'))) check({ dress, outer }, size);
      }
    }
    expect(problems.slice(0, 12), `${problems.length} problems`).toEqual([]);
  }, 600_000);

  it('leaves out a sleeve that the jacket hides, and keeps one that shows', () => {
    const top = { ...of('top')[0], sleeve: 'long' as const };
    const body = bodyOf(SIZES[0]);
    const sleeves = (outer: Garment) =>
      assemble(body, layersOf({ top, outer }, 'closed', false)).map((p) => !!p.sleeve);
    expect(sleeves(of('outer')[0])).toEqual([false, true]);
    expect(sleeves({ ...of('outer')[0], sleeve: 'short' })).toEqual([true, true]);
  });
});

describe('catalogue', () => {
  const all: Garment[] = STYLES.flatMap((style) =>
    garmentsOf(style, { color: '#445566' }).map((garment, i) => ({ ...garment, id: `${style.id}-${i}` })),
  );
  const inSlot = (slot: string) => all.filter((garment) => slotOf(garment) === slot);

  it('has its own id for every style, something in every group and only real colours', () => {
    expect(new Set(STYLES.map(({ id }) => id)).size).toBe(STYLES.length);
    for (const { id } of GROUPS) expect(STYLES.filter(({ group }) => group === id).length, id).toBeGreaterThan(3);
    for (const { hex } of PALETTE) expect(hex).toMatch(/^#[0-9a-f]{6}$/);
    expect(cutsFor('skirt').length).toBeGreaterThan(10);
    // A garment that had long sleeves gets short ones with this style.
    expect(cutsFor('shirt').filter(({ cut }) => cut.sleeve === 'short').length).toBeGreaterThan(0);
    expect(cutsFor('shirt').every(({ cut }) => cut.sleeve && cut.fit && cut.length)).toBe(true);
  });

  it('draws every style on small, large and usual bodies', async () => {
    for (const size of [SIZES[0], SIZES[2], SIZES[4]]) {
      await breathe();
      const body = bodyOf(size);
      for (const garment of all) {
        const name = `${garment.id} ${size}`;
        const bottom = slotOf(garment) === 'bottom';
        for (const button of garment.buttons ? (['closed', 'open'] as const) : (['closed'] as const)) {
          const drawing = bottom ? drawBottom(body, garment) : drawTop(body, garment, button, false);
          expect(JSON.stringify(drawing), name).not.toMatch(/NaN|null|Infinity/);
          for (const piece of assemble(body, layersOf({ [slotOf(garment)]: garment }, button, false))) {
            expect(clean(piece.trunk), name).toBe(true);
            if (piece.sleeve) expect(clean(piece.sleeve), name).toBe(true);
            for (const { mesh } of piece.trims?.cloth ?? [])
              expect(mesh.positions.every(Number.isFinite), name).toBe(true);
          }
        }
      }
    }
  }, 120_000);

  it('keeps the legs inside every skirt and dress', () => {
    for (const size of SIZES) {
      const body = bodyOf(size);
      const leg = legSolid(body);
      for (const garment of all.filter(({ kind }) => kind === 'skirt' || kind === 'dress')) {
        const [piece] = assemble(body, layersOf({ [slotOf(garment)]: garment }, 'closed', false), true).slice(-1);
        const { trunk } = piece;
        let worst = -Infinity;
        for (let y = Math.max(trunk.from, -body.y.ankle) + 0.5; y < -body.y.crotch; y += 3) {
          for (let step = 0; step < 24; step++) {
            const { x, z } = pointAt(leg, y, (step / 24) * Math.PI * 2);
            worst = Math.max(worst, distance(trunk, x, y, z));
          }
        }
        expect(worst, `${garment.id} ${size}`).toBeLessThan(0);
      }
    }
  });

  it('layers every style without one piece coming through another', () => {
    const problems: string[] = [];
    const check = (wearing: Wearing, size: (typeof SIZES)[number]) => {
      const body = bodyOf(size);
      for (const button of ['closed', 'open'] as const) {
        for (const tuck of wearing.bottom && wearing.top && button === 'closed' ? [true, false] : [false]) {
          const overlap = worstOverlap(assemble(body, layersOf(wearing, button, tuck), true), -body.y.hip);
          const names = Object.values(wearing).map((garment) => garment?.id);
          if (overlap > 0.05)
            problems.push(`${names.join(' + ')} ${button} tuck=${tuck} ${size}: ${overlap.toFixed(2)} cm`);
        }
      }
    };
    const [tee] = of('top');
    const [jeans] = of('bottom');
    const [jacket] = of('outer');
    for (const size of [SIZES[0], SIZES[1]]) {
      for (const top of inSlot('top')) {
        check({ top, bottom: jeans }, size);
        check({ top, bottom: jeans, outer: jacket }, size);
      }
      for (const bottom of inSlot('bottom')) check({ top: tee, bottom }, size);
      for (const outer of inSlot('outer')) check({ top: tee, bottom: jeans, outer }, size);
      for (const dress of inSlot('dress')) check({ dress, outer: jacket }, size);
    }
    expect(problems.slice(0, 40), `${problems.length} problems`).toEqual([]);
  }, 300_000);

  it('suggests sets quickly from a closet with everything in it', () => {
    const start = performance.now();
    const ctx = { profile: DEFAULT_PROFILE, scene: SCENES[0], light: LIGHTS[0] };
    expect(matchSets(all, ctx)).toHaveLength(8);
    expect(performance.now() - start).toBeLessThan(4000);
  });
});

describe('collars and bands', () => {
  it('lie on their garment without sinking into it', () => {
    for (const size of SIZES) {
      const body = bodyOf(size);
      for (const garment of SAMPLES.filter((item) => slotOf(item) !== 'bottom')) {
        for (const button of ['closed', 'relaxed', 'open'] as const) {
          const trunk = topSolid(body, garment, { button, tucked: false, under: torsoSection(body), gap: 0.7 });
          const surface = probe(swift(trunk), true);
          const { cloth, buttons } = trimsOf(cutOf(body, garment, button, trunk), trunk, false);
          for (const mesh of [...cloth.map((trim) => trim.mesh), ...buttons]) {
            const name = `${garment.id} ${button} ${size}`;
            expect(mesh.positions.every(Number.isFinite), name).toBe(true);
            let deepest = 0;
            const { positions } = mesh;
            for (let at = 0; at < positions.length; at += 3) {
              deepest = Math.min(deepest, surface(positions[at], positions[at + 1], positions[at + 2]).gap);
            }
            // Only the hidden edges are turned in, by half a centimetre.
            expect(deepest, name).toBeGreaterThan(-0.95);
          }
        }
      }
    }
  });
});

describe('other necklines', () => {
  const heights = (positions: Float32Array) => Array.from(positions).filter((_, i) => i % 3 === 1);

  it('raises a closed collar around the neck', () => {
    for (const size of SIZES) {
      const body = bodyOf(size);
      const garment = { ...of('outer')[0], buttons: false, neck: 'high' as const };
      const [piece] = assemble(body, layersOf({ outer: garment }, 'closed', false)).slice(-1);
      const top = Math.max(...heights(piece.trims?.cloth[0].mesh.positions as Float32Array));
      expect(top, String(size)).toBeGreaterThan(-body.y.neck + 2);
      expect(top, String(size)).toBeLessThan(-body.y.chin + 2);
      expect(piece.trims?.buttons).toEqual([]);
    }
  });

  it('keeps an off-shoulder top and its sleeves below the shoulders', () => {
    for (const size of SIZES) {
      const body = bodyOf(size);
      for (const sleeve of ['none', 'short', 'long'] as const) {
        const garment = { ...of('top')[0], buttons: false, neck: 'bare' as const, sleeve };
        const [piece] = assemble(body, layersOf({ top: garment }, 'closed', false)).slice(-1);
        const band = heights(piece.trims?.cloth[0].mesh.positions as Float32Array);
        expect(band.every(Number.isFinite)).toBe(true);
        expect(Math.max(...band), `${size} ${sleeve}`).toBeLessThan(-body.y.shoulder);
        expect(Math.min(...band), `${size} ${sleeve}`).toBeGreaterThan(-body.y.bust);
        expect(piece.trims?.cloth.length).toBe(1);
        if (piece.sleeve) expect(piece.sleeve.to).toBeLessThan(-body.y.shoulder);
      }
    }
  });
});

describe('3D light', () => {
  it('tints grey cloth in the same direction as the light used for scoring', () => {
    const lightness = (channel: number) => channel ** 2.2;
    for (const light of LIGHTS) {
      const { sun, above, below } = balanced(light);
      const [x, y, z] = RIGS[light.id].sun.from;
      const facing = z / Math.hypot(x, y, z);
      const seen = [0, 1, 2].map((i) => sun[i] * facing + (above[i] + below[i]) / 2);
      const [r, g, b] = hexToRgb(applyGrade('#a8a8a8', light.subject)).map(lightness);
      expect(seen[0] / seen[1], light.id).toBeCloseTo(r / g, 0);
      expect(Math.abs(seen[0] / seen[2] - r / b), light.id).toBeLessThan(0.15);
    }
  });
});

describe('layers', () => {
  const find = (id: string) => SAMPLES.find((garment) => garment.id === id);

  it('adds a tee under an open shirt and never tucks an open shirt in', () => {
    const layers = layersOf({ top: find('s-shirt-white'), bottom: find('s-jeans') }, 'open', true);
    expect(layers.inner?.id).toBe('inner-tee');
    expect(layers.tucked).toBe(false);
  });

  it('gives the button choice to the jacket when one is worn', () => {
    const layers = layersOf(
      { top: find('s-shirt-white'), bottom: find('s-jeans'), outer: find('s-outer-oat') },
      'closed',
      true,
    );
    expect([layers.outerButton, layers.upperButton, layers.tucked]).toEqual(['closed', 'relaxed', true]);
  });
});
