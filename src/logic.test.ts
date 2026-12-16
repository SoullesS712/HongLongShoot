import { describe, expect, it } from 'vitest';
import { buildBody, estimate } from './body';
import { applyGrade, colorName, hexToLab, mainColors, hexToRgb } from './color';
import { DEFAULT_PROFILE, LIGHTS, SAMPLES, SCENES } from './data';
import { buttonAdvice, colorIdeas, judge, matchSets, shapeTips, wearingOf, type Context } from './match';
import { drawBottom, drawTop } from './shapes';
import type { LightId, Look, Profile, SceneId } from './types';

const context = (scene: SceneId, light: LightId, profile: Partial<Profile> = {}): Context => ({
  profile: { ...DEFAULT_PROFILE, ...profile },
  scene: SCENES.find((item) => item.id === scene)!,
  light: LIGHTS.find((item) => item.id === light)!,
});
const part = (look: Look, ctx: Context, name: string) =>
  judge(wearingOf(look, SAMPLES), ctx)!.parts.find((item) => item.part === name)!.score;
const base: Look = { button: 'closed', tuck: false };

describe('body', () => {
  it('grows with weight and keeps the order of landmarks', () => {
    for (const figure of ['f', 'm'] as const) {
      const light = estimate({ figure, height: 170, weight: 55, shape: 'balanced' });
      const heavy = estimate({ figure, height: 170, weight: 90, shape: 'balanced' });
      expect(heavy.waist).toBeGreaterThan(light.waist);
      const { y } = buildBody({ ...DEFAULT_PROFILE, figure });
      const order = [y.chin, y.neck, y.shoulder, y.bust, y.waist, y.hip, y.crotch, y.knee, y.ankle];
      expect([...order].sort((a, b) => a - b)).toEqual(order);
    }
  });

  it('uses typed measurements over estimates', () => {
    const body = buildBody({ ...DEFAULT_PROFILE, custom: { waist: 100 } });
    expect(body.half.waist).toBeCloseTo(17.2);
  });

  it('draws every sample without broken numbers at the extremes', () => {
    for (const [height, weight] of [
      [140, 35],
      [165, 60],
      [205, 160],
      [140, 160],
    ]) {
      for (const figure of ['f', 'm'] as const) {
        const body = buildBody({ ...DEFAULT_PROFILE, figure, height, weight });
        for (const garment of SAMPLES) {
          const upper = ['tee', 'tank', 'shirt', 'knit', 'outer', 'dress'].includes(garment.kind);
          const drawing = upper ? drawTop(body, garment, 'open', false) : drawBottom(body, garment);
          expect(JSON.stringify(drawing)).not.toMatch(/NaN|null|undefined|Infinity/);
        }
      }
    }
  });
});

describe('colour', () => {
  it('names and measures colours', () => {
    expect(colorName('#ffffff')).toBe('ขาว');
    expect(colorName('#a84830')).toBe('แดงอิฐ');
    expect(hexToLab('#ffffff')[0]).toBeCloseTo(100, 0);
  });

  it('finds the largest colour first', () => {
    const pixels = [...Array(80).fill(hexToRgb('#24324f')), ...Array(20).fill(hexToRgb('#f6f6f3'))];
    expect(colorName(mainColors(pixels)[0].hex)).toBe('กรมท่า');
  });

  it('warms colours in the evening', () => {
    const evening = LIGHTS.find((light) => light.id === 'evening')!;
    expect(hexToLab(applyGrade('#c3c6c8', evening.subject))[2]).toBeGreaterThan(hexToLab('#c3c6c8')[2] + 10);
  });
});

describe('match', () => {
  it('marks olive down in a forest compared with white', () => {
    const forest = context('forest', 'cloudy');
    const olive = part({ ...base, topId: 's-shirt-olive', bottomId: 's-jeans' }, forest, 'scene');
    const white = part({ ...base, topId: 's-shirt-white', bottomId: 's-jeans' }, forest, 'scene');
    expect(white).toBeGreaterThan(olive + 15);
  });

  it('warns about white in harsh sun but not under cloud', () => {
    const look = { ...base, topId: 's-shirt-white', bottomId: 's-jeans' };
    expect(part(look, context('sea', 'noon'), 'light')).toBeLessThan(60);
    expect(part(look, context('sea', 'cloudy'), 'light')).toBeGreaterThan(60);
  });

  it('changes with skin tone', () => {
    const look = { ...base, topId: 's-tank-cream', bottomId: 's-jeans' };
    const fair = part(look, context('studio', 'morning', { skin: '#f0d0b8' }), 'skin');
    const deep = part(look, context('studio', 'morning', { skin: '#4b2f22' }), 'skin');
    expect(deep).toBeGreaterThan(fair);
  });

  it('ranks sets and does not repeat one piece more than twice', () => {
    const sets = matchSets(SAMPLES, context('sea', 'evening'));
    expect(sets).toHaveLength(8);
    expect(sets[0].total).toBeGreaterThanOrEqual(sets[7].total);
    const uses = sets.filter(
      (set) => set.look.topId === sets[0].look.topId && set.look.dressId === sets[0].look.dressId,
    );
    expect(uses.length).toBeLessThanOrEqual(2);
  });

  it("puts sets with the user's own clothes first", () => {
    const mine = { ...SAMPLES[0], id: 'mine', color: '#2f6d62', sample: undefined };
    const sets = matchSets([...SAMPLES, mine], context('sea', 'evening'));
    expect(sets[0].look.topId).toBe('mine');
  });

  it('suggests colours that beat a poor choice', () => {
    const ctx = context('forest', 'cloudy');
    const wearing = wearingOf({ ...base, topId: 's-shirt-olive', bottomId: 's-jeans' }, SAMPLES);
    expect(colorIdeas(wearing, ctx)[0].total).toBeGreaterThan(judge(wearing, ctx)!.total);
  });

  it('gives button advice only when there are buttons', () => {
    const ctx = context('sea', 'noon');
    expect(
      buttonAdvice(wearingOf({ ...base, topId: 's-tee-navy', bottomId: 's-jeans' }, SAMPLES), ctx),
    ).toBeUndefined();
    expect(
      buttonAdvice(wearingOf({ ...base, topId: 's-shirt-stripe', bottomId: 's-jeans' }, SAMPLES), ctx)?.state,
    ).toBe('open');
  });

  it('suggests tucking in over a wide leg and stops once tucked', () => {
    const look: Look = { ...base, topId: 's-tee-navy', bottomId: 's-trousers-beige' };
    const wearing = wearingOf(look, SAMPLES);
    const ctx = context('studio', 'morning');
    expect(shapeTips(wearing, look, ctx).some((tip) => tip.apply?.tuck)).toBe(true);
    expect(shapeTips(wearing, { ...look, tuck: true }, ctx).some((tip) => tip.apply?.tuck)).toBe(false);
  });
});
