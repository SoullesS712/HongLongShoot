import { clamp, type Body, type LimbPoint } from './body';
import { curve, cutAt, lineAt, limb, mirrored, p, smooth, type Point } from './geometry';
import type { ButtonState, Detail, Fit, Garment, GarmentPhoto, Length, Shape } from './types';

export interface GarmentDrawing {
  trunk: string[];
  /** Right sleeve only; the left one is mirrored. */
  sleeve?: string;
  /** Fold, seam and button-band lines. */
  lines: string[];
  buttons: Point[];
  /** Right collar or lapel; mirrored for the left. */
  collar?: string;
  /** Where a photo of the garment has to land. */
  box: { top: number; bottom: number; half: number };
}

export const EASE: Record<Fit, number> = { slim: 0.7, regular: 2, loose: 4.6 };
const HANG: Record<Fit, number> = { slim: 0.12, regular: 0.5, loose: 0.95 };
const FLARE: Record<Fit, number> = { slim: 0.94, regular: 1.22, loose: 1.5 };

const PLAIN: Shape = {};
export const shapeOf = ({ shape }: Garment): Shape => shape ?? PLAIN;
export const has = (garment: Garment, detail: Detail) => Boolean(garment.shape?.details?.includes(detail));

export const easeOf = (garment: Garment) =>
  EASE[garment.fit] + (garment.kind === 'outer' ? 1.8 : 0) + (shapeOf(garment).ease ?? 0);

/** Lower edge of a garment whose style has its own length; the user's choice moves it up or down. */
const hemOf = (body: Body, hem: number, length: Length, [short, long]: [number, number], limits: [number, number]) =>
  body.height * (clamp(hem + { short, regular: 0, long }[length], ...limits) - 1);

/** No sleeves and no shoulders: the upper edge runs straight across the chest. */
export const isBare = ({ neck }: Pick<Garment, 'neck'>) => neck === 'bare' || neck === 'straps';

/**
 * The photo to show on the figure, if any. Long sleeves that hang against the body leave no gap to find the trunk by,
 * so there the trunk is taken to be the middle of the picture.
 */
export function shownPhoto({ photo, flat, sleeve }: Garment): GarmentPhoto | undefined {
  if (!photo || flat) return undefined;
  const span = photo.right - photo.left;
  if (sleeve !== 'long' || span < 0.85) return photo;
  return { ...photo, left: photo.left + span * 0.17, right: photo.right - span * 0.17 };
}

export function bodyOutline(body: Body): string {
  const { y, half, leg } = body;
  const foot = body.height * 0.024;
  const [thigh, mid, knee, calf, ankle] = leg;
  return smooth(
    mirrored([
      p(0, y.chin - 2),
      p(half.neck, y.chin - 1),
      p(half.neck, y.neck - 1),
      p(half.shoulder * 0.55, y.shoulder - body.height * 0.009),
      p(half.shoulder * 0.86, y.shoulder + 1.5),
      p(half.bust * 0.98, y.bust - body.height * 0.03),
      p(half.bust, y.bust),
      p((half.bust + half.waist) / 2, (y.bust + y.waist) / 2 + 1),
      p(half.waist, y.waist),
      p((half.waist + half.hip) / 2 + 0.8, (y.waist + y.hip) / 2 - 1),
      p(half.hip, y.hip),
      p(thigh.x + thigh.w - 0.2, thigh.y + 2),
      p(mid.x + mid.w, mid.y),
      p(knee.x + knee.w, knee.y),
      p(calf.x + calf.w, calf.y),
      p(ankle.x + ankle.w, ankle.y),
      p(ankle.x + foot * 1.25, -foot * 0.8),
      p(ankle.x + foot * 0.9, 0),
      p(ankle.x - foot * 0.55, 0),
      p(ankle.x - ankle.w, ankle.y),
      p(calf.x - calf.w * 0.92, calf.y),
      p(knee.x - knee.w * 0.92, knee.y),
      p(mid.x - mid.w * 0.94, mid.y),
      p(0.35, y.crotch + 3),
      p(0, y.crotch, true),
    ]),
  );
}

export function armOutline(body: Body): string {
  const wrist = body.arm[body.arm.length - 1];
  const hand = body.height * 0.0165;
  return limb(
    [
      ...body.arm,
      { x: wrist.x + 0.5, y: wrist.y + body.height * 0.024, w: hand },
      { x: wrist.x + 0.3, y: wrist.y + body.height * 0.06, w: hand * 0.72 },
    ],
    { capStart: true, capEnd: true },
  );
}

/** Half width at the waist: loose cloth hangs from the bust instead of following the body. */
export function waistOf(body: Body, garment: Garment): number {
  const { bust, waist } = body.half;
  const outer = garment.kind === 'outer' ? 1.5 : 0;
  const { waist: fitted, ease = 0 } = shapeOf(garment);
  const hang = fitted === undefined ? HANG[garment.fit] : 1 - fitted;
  return waist + Math.max(0, bust - waist) * hang + EASE[garment.fit] * 0.8 + outer + ease * (0.4 + hang * 0.6);
}

export function necklineOf(
  body: Body,
  garment: Garment,
  button: ButtonState,
): { x: number; depth: number; vee: boolean; square?: boolean } {
  const { half, height } = body;
  if (garment.neck === 'high') return { x: half.neck + 0.8, depth: height * 0.006, vee: false };
  if (isBare(garment)) {
    // Straight across, just above the bust.
    const depth = body.y.bust - height * 0.028 - (body.y.neck + height * 0.006);
    return { x: half.bust + easeOf(garment), depth, vee: false };
  }
  const around = (x: number, share: number) => ({ x: half.neck + x, depth: height * share, vee: false });
  switch (garment.neck) {
    case 'round':
      return around(garment.kind === 'knit' ? 0.8 : 1.6, 0.018);
    case 'vee':
      return { ...around(2.2, garment.kind === 'outer' ? 0.13 : 0.085), vee: true };
    case 'scoop':
      return around(3.8, 0.066);
    case 'square':
      return { ...around(4.6, 0.066), square: true };
    case 'boat':
      return { x: half.shoulder * 0.66, depth: height * 0.02, vee: false };
    case 'halter':
      return around(0.6, 0.01);
    case 'hood':
      return around(1.6, 0.03);
    case 'collar':
      return { ...around(1.2, { closed: 0.012, relaxed: 0.07, open: 0.1 }[button]), vee: true };
    case 'lapel':
      return { ...around(1.2, garment.kind === 'outer' ? 0.165 : 0.1), vee: true };
  }
  switch (garment.kind) {
    case 'shirt':
    case 'outer': {
      const depth = { closed: 0.012, relaxed: 0.07, open: 0.1 }[button];
      return { x: half.neck + 1.2, depth: height * (garment.kind === 'outer' ? 0.165 : depth), vee: true };
    }
    case 'tank':
      return { x: half.neck + 4, depth: height * 0.062, vee: false };
    case 'dress':
      return { x: half.neck + 3.5, depth: height * 0.062, vee: garment.sleeve !== 'short' };
    case 'knit':
      return { x: half.neck + 0.8, depth: height * 0.012, vee: false };
    default:
      return { x: half.neck + 1.8, depth: height * 0.02, vee: false };
  }
}

/** Right edge of a top, from the neck down to just above the hem. */
function sideOf(body: Body, garment: Garment, hemY: number, neckX: number): Point[] {
  const { y, half, height } = body;
  const ease = easeOf(garment);
  const strap = garment.sleeve === 'none';
  const shoulderX = strap
    ? Math.min(half.shoulder * 0.74, neckX + (garment.neck === 'halter' ? 1 : 5))
    : half.shoulder - 1.4;
  return [
    p(neckX, y.neck + height * 0.006, true),
    p(shoulderX, y.shoulder + (strap ? -0.6 : 0.8), strap),
    p(half.bust + ease * 0.75, y.bust - height * 0.02),
    p(half.bust + ease, y.bust),
    p(waistOf(body, garment), y.waist),
  ].filter((point) => point.y < hemY - 1);
}

export function hemHalfOf(body: Body, garment: Garment, hemY: number): number {
  const { y, half } = body;
  const waistX = waistOf(body, garment);
  const { flare = 0 } = shapeOf(garment);
  if (hemY < y.waist) {
    const above = clamp((y.waist - hemY) / (y.waist - y.bust), 0, 1);
    return waistX + (half.bust + easeOf(garment) - waistX) * above + flare;
  }
  const share = Math.min(1, (hemY - y.waist) / (y.hip - y.waist));
  if (has(garment, 'rib')) return Math.max(half.waist, half.waist + (half.hip - half.waist) * share) + 1.4;
  return Math.max(waistX + (half.hip + easeOf(garment) * 0.7 - waistX) * share, waistX * 0.97) + flare;
}

/** Centre line of the right sleeve with the room its style adds on top of the fit. */
export function sleeveLine(body: Body, garment: Garment): (LimbPoint & { room: number })[] {
  const { arm } = body;
  const { sleeve, arm: rooms } = shapeOf(garment);
  const [shoulder, , elbow] = arm;
  const wrist = arm[arm.length - 1];
  const short = (elbow.y - shoulder.y) * (garment.fit === 'loose' ? 0.85 : 0.6);
  const usual = garment.sleeve === 'long' ? wrist.y - shoulder.y : short;
  const reach = sleeve === undefined ? usual : (wrist.y - shoulder.y) * sleeve;
  const line = cutAt(arm, shoulder.y + reach);
  if (!rooms) return line.map((point) => ({ ...point, room: 0 }));
  const room = curve(rooms);
  return [0, 0.15, 0.3, 0.45, 0.6, 0.75, 0.9, 1].map((share) => ({
    ...lineAt(arm, shoulder.y + reach * share),
    room: room(share),
  }));
}

function sleeveOf(body: Body, garment: Garment): string | undefined {
  if (garment.sleeve === 'none') return undefined;
  const ease = EASE[garment.fit] * 0.55 + (garment.kind === 'outer' ? 1.3 : 0.5);
  const long = garment.sleeve === 'long';
  const line = sleeveLine(body, garment).map((point) => ({ ...point, w: point.w + point.room }));
  if (garment.neck === 'bare') {
    // Off the shoulders, the sleeve starts level with the top of the bodice.
    const level = body.y.neck + body.height * 0.006 + necklineOf(body, garment, 'closed').depth;
    const above = cutAt(line, level);
    line.splice(0, above.length - 1, { ...above[above.length - 1], room: 0 });
  }
  const last = line.length - 1;
  const flare = long || shapeOf(garment).arm ? 0.2 : 1;
  return limb(
    // Less room at the shoulder, or the sleeve head puffs out.
    line.map((point, index) => ({
      ...point,
      w: point.w + ease * (index === 0 ? 0.35 : 1) + (index === last ? flare : 0),
    })),
    { capStart: true },
  );
}

export function topHem(body: Body, garment: Garment, tucked: boolean): number {
  const { hem } = shapeOf(garment);
  if (hem !== undefined && garment.kind === 'dress')
    return hemOf(body, hem, garment.length, [-0.145, 0.125], [0.58, 0.965]);
  if (hem !== undefined && !tucked) return hemOf(body, hem, garment.length, [-0.07, 0.08], [0.345, 0.95]);
  if (garment.kind === 'dress') return body.height * ({ short: 0.655, regular: 0.8, long: 0.925 }[garment.length] - 1);
  if (tucked) return body.y.waist + 4;
  return body.height * ({ short: 0.42, regular: 0.5, long: 0.58 }[garment.length] - 1);
}

/** Half width of a skirt at a height, for styles with an outline of their own. */
function outlineAt(body: Body, garment: Garment, skirt: NonNullable<Shape['skirt']>, y: number, hemY: number): number {
  const share = clamp((y - body.y.hip) / (hemY - body.y.hip), 0, 1);
  const fit = { slim: -0.07, regular: 0, loose: 0.14 }[garment.fit];
  // Even the tightest skirt goes around both legs.
  const { x, w } = lineAt(body.leg, Math.max(y, body.leg[0].y));
  return Math.max(body.half.hip * (curve(skirt)(share) + fit * share), x + w + 1.2);
}

/** Heights and half widths of a skirt on the way from the hips to the hem. */
export function skirtSteps(body: Body, garment: Garment, hemY: number): [y: number, half: number][] {
  const { skirt } = shapeOf(garment);
  if (!skirt) return [[hemY, skirtHalf(body, garment, hemY)]];
  const { hip } = body.y;
  return [0.15, 0.3, 0.45, 0.6, 0.75, 0.88, 0.95, 1].map((share) => {
    const y = hip + (hemY - hip) * share;
    return [y, outlineAt(body, garment, skirt, y, hemY)];
  });
}

export function skirtHalf(body: Body, garment: Garment, hemY: number): number {
  const { skirt } = shapeOf(garment);
  if (skirt) return outlineAt(body, garment, skirt, hemY, hemY);
  const share = (hemY - body.y.hip) / (body.y.ankle - body.y.hip);
  return body.half.hip * (1 + (FLARE[garment.fit] - 1) * (0.55 + share * 0.6));
}

/** Evenly spread fold lines between two horizontals. */
function folds(topHalf: number, top: number, bottomHalf: number, bottom: number, count: number): string[] {
  return Array.from({ length: count }, (_, index) => {
    const across = 1 - (2 * (index + 0.5)) / count;
    return `M${topHalf * across} ${top}L${bottomHalf * across} ${bottom}`;
  });
}

function collarOf(
  body: Body,
  garment: Garment,
  button: ButtonState,
  neck: { x: number; depth: number },
): string | undefined {
  const top = body.y.neck + body.height * 0.006;
  const style = garment.neck ?? ({ shirt: 'collar', outer: 'lapel' } as Partial<Record<string, string>>)[garment.kind];
  const root = [p(neck.x - 1.4, top - 2.2, true), p(neck.x + 1.3, top + 0.2, true)];
  if (style === 'high' || style === 'hood') {
    const rise = style === 'hood' ? 3 : (shapeOf(garment).stand ?? 5) * 0.8;
    return smooth([
      p(0, top + neck.depth, true),
      p(0, top - rise, true),
      p(neck.x - 0.6, top - rise, true),
      p(neck.x + (style === 'hood' ? 4 : 0.6), top + 1, true),
    ]);
  }
  if (style === 'lapel') {
    const meet = button === 'open' ? p(body.half.bust * 0.3, body.y.bust + 1, true) : p(0, top + neck.depth, true);
    return smooth([...root, p(neck.x + 3.6, top + neck.depth * 0.5, true), meet]);
  }
  if (style !== 'collar') return undefined;
  if (button === 'closed') {
    return smooth([...root, p(body.half.neck * 0.8, top + body.height * 0.034, true), p(0.3, top + neck.depth, true)]);
  }
  return smooth([
    ...root,
    p(neck.x + 1.6, top + body.height * 0.034, true),
    p(neck.x * 0.5, top + neck.depth * 0.55, true),
  ]);
}

/** Two separate front panels, for a shirt or jacket worn open. */
function openPanels(
  body: Body,
  side: Point[],
  hemHalf: number,
  hemY: number,
): Pick<GarmentDrawing, 'trunk' | 'buttons'> {
  const gapTop = body.half.bust * 0.3;
  const gapHem = body.half.waist * 0.42;
  const start = body.y.bust + 2;
  const panel = [p(gapHem, hemY, true), p(gapTop, start), ...side, p(hemHalf, hemY, true)];
  const buttons = Array.from({ length: 5 }, (_, index) => {
    const t = (index + 0.6) / 5;
    return p(gapTop + (gapHem - gapTop) * t + 1.1, start + (hemY - start - 2) * t);
  });
  return { trunk: [smooth(panel), smooth(panel.map((point) => ({ ...point, x: -point.x })))], buttons };
}

export function drawTop(body: Body, garment: Garment, button: ButtonState, tucked: boolean): GarmentDrawing {
  const { y, half, height } = body;
  const dress = garment.kind === 'dress';
  const bare = isBare(garment);
  const hemY = topHem(body, garment, tucked);
  const neck = necklineOf(body, garment, button);
  const top = y.neck + height * 0.006;
  const neckLow = top + neck.depth;
  const side = sideOf(body, garment, hemY, neck.x);
  const steps = dress ? skirtSteps(body, garment, hemY) : [];
  const hemHalf = dress ? skirtHalf(body, garment, hemY) : hemHalfOf(body, garment, hemY);
  const waistX = waistOf(body, garment);
  if (dress) {
    side.splice(-1, 1, ...bodiceOf(body, garment, hemY).map(([at, width]) => p(width, at)));
    side.push(...steps.slice(0, -1).map(([at, width]) => p(width, at)));
  }

  const drawing: GarmentDrawing = {
    trunk: [],
    sleeve: sleeveOf(body, garment),
    lines: [],
    buttons: [],
    collar: collarOf(body, garment, button, neck),
    // Full length even when tucked in, so a photo is hidden by the waistband instead of squashed.
    // A photo of a high collar or hood reaches further up than the neckline.
    box: {
      top: bare ? neckLow : top - (garment.neck === 'high' || garment.neck === 'hood' ? height * 0.028 : 0),
      bottom: topHem(body, garment, false) + 1,
      half: dress ? Math.max(hemHalf, ...steps.map(([, width]) => width)) : half.bust + easeOf(garment),
    },
  };

  if (button === 'open' && garment.buttons && !dress) {
    Object.assign(drawing, openPanels(body, side, hemHalf, hemY));
  } else {
    const square = [p(0, neckLow, true), p(neck.x * 0.94, neckLow, true)];
    const round = [p(0, neckLow), p(neck.x * 0.72, top + neck.depth * 0.62)];
    const start = neck.square ? square : neck.vee ? [p(0, neckLow, true)] : round;
    const upper = bare
      ? [p(0, neckLow, true), p(neck.x, neckLow, true), ...side.filter((point) => point.y > neckLow + 1)]
      : [...start, ...side];
    const outline = [...upper, p(hemHalf, hemY, true), p(0, hemY + (dress ? 1.4 : 0.8))];
    drawing.trunk.push(smooth(mirrored(outline)));
    if (garment.buttons) {
      const double = has(garment, 'double');
      drawing.lines.push(`M${double ? 5 : 0} ${neckLow}L${double ? 5 : 0} ${hemY}`);
      if (double) {
        for (const x of [-4.6, 4.6]) for (const down of [1, 10, 19]) drawing.buttons.push(p(x, neckLow + down));
      } else if (!has(garment, 'zip') && !has(garment, 'biker')) {
        for (let at = neckLow + 2; at < hemY - 2; at += height * 0.047) drawing.buttons.push(p(0, at));
      }
    }
  }

  if (dress && shapeOf(garment).tiers) {
    const widthAt = curve([[y.waist, waistX], ...steps]);
    for (const at of tiersOf(garment, shapeOf(garment).raise ? y.waist : top + height * 0.1, hemY)) {
      const wide = at < y.waist ? waistX * 1.04 : widthAt(at);
      drawing.lines.push(`M${-wide} ${at}Q0 ${at + 2} ${wide} ${at}`);
    }
  } else if (dress) {
    drawing.lines.push(...folds(waistX * 0.85, y.waist + 3, hemHalf * 0.9, hemY, garment.fit === 'slim' ? 2 : 4));
  } else {
    drawing.lines.push(
      `M${waistX * 0.95} ${y.waist - 5}Q${waistX * 0.7} ${y.waist - 2} ${waistX * 0.5} ${y.waist - 1}`,
      `M${-waistX * 0.95} ${y.waist - 7}Q${-waistX * 0.7} ${y.waist - 3} ${-waistX * 0.45} ${y.waist - 3}`,
    );
  }
  if (garment.neck === 'straps') {
    for (const s of [-1, 1])
      drawing.lines.push(`M${s * half.bust * 0.5} ${neckLow}L${s * half.neck * 1.35} ${y.shoulder - 3}`);
  }
  drawing.lines.push(...detailLines(body, garment, { top: neckLow, hemY, hemHalf, waistX }));
  if (garment.kind === 'knit' && !tucked) {
    drawing.lines.push(`M${-hemHalf} ${hemY - 3}Q0 ${hemY - 2} ${hemHalf} ${hemY - 3}`);
  }
  return drawing;
}

/** Heights and half widths of a dress between the bust and the hips. */
export function bodiceOf(body: Body, garment: Garment, hemY: number): [y: number, half: number][] {
  const { y, half } = body;
  const ease = easeOf(garment);
  const { raise = 0 } = shapeOf(garment);
  const hips = half.hip + ease;
  if (raise === 0) {
    const waist = waistOf(body, garment);
    // A full skirt opens from the waist, not from the hips.
    const full = waist + (skirtHalf(body, garment, hemY) - waist) * ((y.hip - y.waist) / (hemY - y.waist));
    return [
      [y.waist, waist],
      [y.hip, shapeOf(garment).skirt ? Math.max(hips, full) : hips],
    ];
  }
  // Gathered under the bust, or only at the hips.
  const at = raise > 0 ? y.waist + (y.bust - y.waist) * raise : y.waist + (y.waist - y.hip) * raise;
  const fitted = half.waist + (raise > 0 ? (half.bust - half.waist) * raise : (half.hip - half.waist) * -raise);
  const seam = fitted + ease * 0.8;
  if (raise < 0) return [[at, seam + 1]];
  const hem = skirtHalf(body, garment, hemY);
  const fall = seam + (hem - seam) * ((y.hip - at) / (hemY - at));
  return [
    [at, seam],
    [y.hip, Math.max(hips, fall)],
  ];
}

interface Frame {
  top: number;
  hemY: number;
  hemHalf: number;
  waistX: number;
}

/** Belts, zips, ruffles and the like, as plain lines. */
function detailLines(body: Body, garment: Garment, { top, hemY, hemHalf, waistX }: Frame): string[] {
  const lines: string[] = [];
  const level = (at: number, half: number) => lines.push(`M${-half} ${at}Q0 ${at + 1.2} ${half} ${at}`);
  const { waist } = body.y;
  if (has(garment, 'belt')) [waist - 2, waist + 2].forEach((at) => level(at, waistX * 0.99));
  if (has(garment, 'zip')) lines.push(`M-0.4 ${top}L-0.4 ${hemY}`, `M0.4 ${top}L0.4 ${hemY}`);
  if (has(garment, 'biker')) lines.push(`M${waistX * 0.62} ${top + 4}L${waistX * 0.18} ${hemY}`);
  if (has(garment, 'wrap')) lines.push(`M${-waistX * 0.15} ${top}L${waistX * 0.8} ${Math.min(waist, hemY - 4)}`);
  if (has(garment, 'rib') && garment.kind !== 'knit') level(hemY - 4.5, hemHalf);
  if (has(garment, 'placket')) lines.push(`M-1.4 ${top}L-1.4 ${top + 11}L1.4 ${top + 11}L1.4 ${top}`);
  if (has(garment, 'quilt')) for (let at = top + 8; at < hemY - 3; at += 7) level(at, waistX * 1.02);
  return lines;
}

/** Edges of the ruffles of a skirt or dress. */
export function tiersOf(garment: Garment, from: number, to: number): number[] {
  const { tiers = 0 } = shapeOf(garment);
  return Array.from({ length: Math.max(0, tiers - 1) }, (_, i) => from + ((to - from) * (i + 1)) / tiers);
}

export function drawSkirt(body: Body, garment: Garment): GarmentDrawing {
  const { y, half } = body;
  const top = y.waist + 0.6;
  const waistX = half.waist + 0.9;
  const ease = EASE[garment.fit] * 0.6 + 0.3;
  const hemY = skirtHem(body, garment);
  const steps = skirtSteps(body, garment, hemY);
  const hem = steps[steps.length - 1][1];
  const outline = mirrored([
    p(0, top),
    p(waistX, top, true),
    p((waistX + half.hip + ease) / 2 + 1, (top + y.hip) / 2 - 1),
    p(half.hip + ease, y.hip),
    ...steps.slice(0, -1).map(([at, width]) => p(width, at)),
    p(hem, hemY, true),
    p(0, hemY + 1.6),
  ]);
  const { folds: own, tiers } = shapeOf(garment);
  const usual = { slim: 0, regular: 3, loose: 9 }[garment.fit];
  const pleats = own ? Math.min(11, Math.round(own[0] / 2.6)) : usual;
  const level = (at: number, width: number) => `M${-width} ${at}Q0 ${at + 2} ${width} ${at}`;
  const widthAt = curve([[y.hip, half.hip + ease], ...steps]);
  return {
    trunk: [smooth(outline)],
    lines: [
      `M${-waistX} ${top + 3}L${waistX} ${top + 3}`,
      ...(tiers
        ? tiersOf(garment, top, hemY).map((at) => level(at, widthAt(at)))
        : folds(waistX, top + 3, hem, hemY + 0.6, pleats)),
      ...(has(garment, 'wrap')
        ? [`M${waistX * 0.5} ${top + 3}Q${hem * 0.5} ${(top + hemY) / 2} ${hem * 0.3} ${hemY}`]
        : []),
      ...(has(garment, 'slit') ? [`M${hem * 0.45} ${hemY}L${hem * 0.5} ${hemY - (hemY - y.hip) * 0.6}`] : []),
      ...(has(garment, 'zip') ? [`M0 ${top}L0 ${hemY}`] : []),
    ],
    buttons: [],
    box: { top, bottom: hemY + 1.6, half: Math.max(half.hip + ease, ...steps.map(([, width]) => width)) },
  };
}

export function skirtHem(body: Body, garment: Garment): number {
  const { hem } = shapeOf(garment);
  if (hem !== undefined) return hemOf(body, hem, garment.length, [-0.13, 0.12], [0.57, 0.965]);
  return body.height * ({ short: 0.63, regular: 0.8, long: 0.925 }[garment.length] - 1);
}

/** Centre line and half widths of one trouser leg, from mid-thigh to the hem. */
export function trouserLegs(body: Body, garment: Garment) {
  const { height, leg } = body;
  const reach =
    garment.kind === 'shorts'
      ? { short: 0.6, regular: 0.66, long: 0.71 }
      : { short: 0.88, regular: 0.955, long: 0.975 };
  const { hem, leg: room } = shapeOf(garment);
  const shorts = garment.kind === 'shorts';
  const hemY =
    hem === undefined
      ? height * (reach[garment.length] - 1)
      : hemOf(body, hem, garment.length, shorts ? [-0.05, 0.05] : [-0.07, 0.02], shorts ? [0.555, 0.78] : [0.7, 0.978]);
  if (room) {
    const { crotch } = body.y;
    const rooms = curve(room);
    const fit = { slim: -0.7, regular: 0, loose: 1.8 }[garment.fit];
    const heights = [0.12, 0.3, 0.45, 0.6, 0.75, 0.9, 1].map((share) => crotch + (hemY - crotch) * share);
    const legs = heights.map((y, index) => {
      const point = lineAt(leg, y);
      const share = (y - crotch) / (hemY - crotch);
      const extra = Math.max(0.5, rooms(share) + fit * (0.4 + share * 0.6));
      // Wide legs stand away from each other, so each keeps its own outline.
      return { x: point.x + extra * 0.32, y, w: point.w + extra, corner: index === heights.length - 1 };
    });
    return { hemY, legs };
  }
  const add = { slim: 0.6, regular: 1.5, loose: 4 }[garment.fit];
  const shift = garment.fit === 'loose' ? 1.8 : 0.3;
  const line = cutAt(leg, hemY);
  if (line[line.length - 1].y < hemY - 0.1) line.push({ ...line[line.length - 1], y: hemY });

  // Straight and wide legs fall from the knee instead of hugging the calf.
  const legs = line.slice(1).map((point, index) => ({
    x: point.x + shift,
    y: point.y,
    w: (garment.fit === 'slim' ? point.w : Math.max(point.w, leg[2].w + 0.6)) + add * (index === 0 ? 0.7 : 1),
    corner: index === line.length - 2,
  }));
  return { hemY, legs };
}

export function drawTrousers(body: Body, garment: Garment): GarmentDrawing {
  const { y, half } = body;
  const top = y.waist + 0.6;
  const waistX = half.waist + 0.9;
  const ease = EASE[garment.fit] * 0.6 + 0.3;
  const { hemY, legs } = trouserLegs(body, garment);
  const outer = legs.map((point) => p(point.x + point.w, point.y, point.corner));
  const inner = legs.map((point) => p(Math.max(0.35, point.x - point.w), point.y, point.corner)).reverse();
  const outline = mirrored([
    p(0, top),
    p(waistX, top, true),
    p((waistX + half.hip + ease) / 2 + 0.8, (top + y.hip) / 2 - 1),
    p(half.hip + ease, y.hip),
    ...outer,
    ...inner,
    p(0, y.crotch + 2, true),
  ]);
  const pocket = (sign: number) =>
    `M${sign * waistX * 0.95} ${top + 4}Q${sign * half.hip * 0.8} ${top + 8} ${sign * (half.hip + ease - 0.5)} ${top + 10}`;
  return {
    trunk: [smooth(outline)],
    lines: [`M${-waistX} ${top + 3}L${waistX} ${top + 3}`, `M0 ${top + 3}L0 ${y.crotch + 2}`, pocket(1), pocket(-1)],
    buttons: [],
    box: { top, bottom: hemY, half: Math.max(half.hip + ease, ...outer.map((point) => point.x)) },
  };
}

export function drawBottom(body: Body, garment: Garment): GarmentDrawing {
  return garment.kind === 'skirt' ? drawSkirt(body, garment) : drawTrousers(body, garment);
}
