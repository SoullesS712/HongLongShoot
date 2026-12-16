import type { BodyShape, Figure, Measurements, Profile } from './types';

export interface LimbPoint {
  x: number;
  y: number;
  w: number;
}

/** Centimetres. The figure stands on y = 0 and grows upwards into negative y. */
export interface Body {
  figure: Figure;
  height: number;
  y: Record<'chin' | 'neck' | 'shoulder' | 'bust' | 'waist' | 'hip' | 'crotch' | 'knee' | 'calf' | 'ankle', number>;
  /** Half widths seen from the front. */
  half: Record<'neck' | 'shoulder' | 'bust' | 'waist' | 'hip', number>;
  leg: LimbPoint[];
  arm: LimbPoint[];
  head: { cy: number; rx: number; ry: number };
}

export const LIMITS = {
  height: [140, 205],
  weight: [35, 160],
  bust: [65, 150],
  waist: [50, 150],
  hip: [70, 160],
} as const;

const SHAPE_SHIFT: Record<BodyShape, Measurements & { shoulder: number }> = {
  balanced: { bust: 0, waist: 0, hip: 0, shoulder: 0 },
  straight: { bust: -1, waist: 5, hip: -4, shoulder: -0.3 },
  shoulder: { bust: 4, waist: 0, hip: -4, shoulder: 1.6 },
  hip: { bust: -3, waist: 0, hip: 6, shoulder: -1 },
  middle: { bust: 2, waist: 11, hip: 1, shoulder: 0 },
};

export const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export function bmi(height: number, weight: number): number {
  return weight / (height / 100) ** 2;
}

/** Rough circumferences from height, weight and shape. Used only to draw, never to pick a size. */
export function estimate(profile: Pick<Profile, 'figure' | 'height' | 'weight' | 'shape'>): Measurements {
  const { figure, height, weight, shape } = profile;
  const shift = SHAPE_SHIFT[shape];
  const base =
    figure === 'f'
      ? { bust: 84, waist: 66, hip: 91, ref: 20.5, tall: 162, gain: { bust: 2.2, waist: 2.5, hip: 2 } }
      : { bust: 95, waist: 79, hip: 94, ref: 22, tall: 172, gain: { bust: 2.3, waist: 2.7, hip: 1.9 } };
  const scale = height / base.tall;
  const extra = bmi(height, weight) - base.ref;
  const size = (part: keyof Measurements) =>
    Math.round(clamp((base[part] + extra * base.gain[part]) * scale + shift[part], LIMITS[part][0], LIMITS[part][1]));
  return { bust: size('bust'), waist: size('waist'), hip: size('hip') };
}

export function measurements(profile: Profile): Measurements {
  return { ...estimate(profile), ...profile.custom };
}

export function buildBody(profile: Profile): Body {
  const { figure, height: h, weight, shape } = profile;
  const size = measurements(profile);
  const female = figure === 'f';
  const extra = clamp(bmi(h, weight) - (female ? 20.5 : 22), -5, 18);
  const at = (fraction: number) => -h * (1 - fraction);

  const y = {
    chin: at(0.128),
    neck: at(0.158),
    shoulder: at(0.184),
    bust: at(0.268),
    waist: at(female ? 0.375 : 0.395),
    hip: at(0.49),
    crotch: at(0.53),
    knee: at(0.73),
    calf: at(0.8),
    ankle: at(0.95),
  };
  const half = {
    neck: (female ? 0.03 : 0.035) * h + extra * 0.12,
    shoulder: (female ? 0.12 : 0.139) * h + extra * 0.2 + SHAPE_SHIFT[shape].shoulder,
    bust: size.bust * (female ? 0.162 : 0.168),
    waist: size.waist * 0.172,
    hip: size.hip * (female ? 0.18 : 0.173),
  };

  const thigh = half.hip * 0.49;
  const knee = h * 0.032 + extra * 0.17;
  const calf = h * 0.0335 + extra * 0.16;
  const ankle = h * 0.0205 + extra * 0.06;
  const leg = [
    { x: half.hip - thigh, y: y.crotch, w: thigh },
    { x: half.hip * 0.52, y: (y.crotch + y.knee) / 2, w: (thigh + knee) / 2 + 0.6 },
    { x: half.hip * 0.54, y: y.knee, w: knee },
    { x: half.hip * 0.56, y: y.calf, w: calf },
    { x: half.hip * 0.57, y: y.ankle, w: ankle },
  ];

  const upper = (female ? 0.0245 : 0.031) * h + extra * 0.16;
  const shoulderX = half.shoulder - upper;
  const wristX = Math.max(half.shoulder + 3.5, half.hip + 5.5);
  const arm = [
    { x: shoulderX, y: y.shoulder + upper * 0.95, w: upper },
    { x: shoulderX + (wristX - shoulderX) * 0.3, y: at(0.29), w: upper * 0.93 },
    { x: shoulderX + (wristX - shoulderX) * 0.62, y: at(0.385), w: upper * 0.76 },
    { x: shoulderX + (wristX - shoulderX) * 0.82, y: at(0.43), w: upper * 0.74 },
    { x: wristX, y: at(0.495), w: upper * 0.5 },
  ];

  const ry = h * 0.066;
  return { figure, height: h, y, half, leg, arm, head: { cy: -h + ry, rx: ry * (female ? 0.74 : 0.78), ry } };
}
