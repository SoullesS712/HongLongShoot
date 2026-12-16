import { applyGrade, hexToRgb, type Rgb } from '../color';
import type { Light } from '../data';
import type { LightId } from '../types';

export interface Rig {
  /** Main light: colour, share of full brightness and where it comes from. */
  sun: { color: string; power: number; from: [number, number, number]; blur: number };
  sky: { above: string; below: string; power: number };
  shadow: number;
}

/** Same directions as the 2D lights: morning from the left, evening low from the right, night from a lamp on the left. */
export const RIGS: Record<LightId, Rig> = {
  morning: {
    sun: { color: '#ffe3bf', power: 0.72, from: [-5, 4.2, 4.6], blur: 6 },
    sky: { above: '#e6eff5', below: '#d9cbb6', power: 0.6 },
    shadow: 0.26,
  },
  noon: {
    sun: { color: '#fffaf0', power: 1.05, from: [1.6, 8, 4.2], blur: 1.5 },
    sky: { above: '#e3effa', below: '#d8d3c6', power: 0.58 },
    shadow: 0.46,
  },
  cloudy: {
    sun: { color: '#f3f6f8', power: 0.16, from: [0.5, 8, 4], blur: 12 },
    sky: { above: '#eef3f7', below: '#b9bfc3', power: 0.92 },
    shadow: 0.2,
  },
  evening: {
    sun: { color: '#ffa95c', power: 1.05, from: [6, 2.9, 3], blur: 4 },
    sky: { above: '#e9c3ae', below: '#c48d63', power: 0.5 },
    shadow: 0.36,
  },
  night: {
    sun: { color: '#ffbe78', power: 0.78, from: [-4.4, 5, 3.6], blur: 5 },
    sky: { above: '#6377ad', below: '#39466d', power: 0.42 },
    shadow: 0.5,
  },
};

const linear = (hex: string) =>
  hexToRgb(hex).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)) as Rgb;

/** Leaves room for the side that faces the light to be brighter than the front. */
const HEADROOM = 0.84;

/** How a light changes each channel. Measured on grey, because white would already be clipped. */
export function tintOf(light: Light): Rgb {
  const grey = '#a8a8a8';
  const plain = linear(grey);
  const change = linear(applyGrade(grey, light.subject)).map((channel, i) => channel / plain[i]);
  const limit = Math.max(1, Math.max(...change) / 1.1);
  return change.map((channel) => channel / limit) as Rgb;
}

/**
 * Linear light colours, scaled so that cloth facing the viewer looks the way the score assumes it does.
 * Without this the 3D picture and the advice would disagree about colour.
 */
export function balanced(light: Light): { sun: Rgb; above: Rgb; below: Rgb } {
  const { sun, sky } = RIGS[light.id];
  const facing = sun.from[2] / Math.hypot(...sun.from);
  const scale = (hex: string, power: number) => linear(hex).map((channel) => channel * power) as Rgb;
  const beam = scale(sun.color, sun.power);
  const above = scale(sky.above, sky.power);
  const below = scale(sky.below, sky.power);
  const gain = tintOf(light).map((goal, i) => (goal * HEADROOM) / (beam[i] * facing + (above[i] + below[i]) / 2));
  const fix = (rgb: Rgb) => rgb.map((channel, i) => channel * gain[i]) as Rgb;
  return { sun: fix(beam), above: fix(above), below: fix(below) };
}
