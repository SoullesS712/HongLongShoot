import type { Body } from './body';
import { cutAt, limb, mirrored, p, smooth, type Point } from './geometry';
import type { ButtonState, Fit, Garment, GarmentPhoto } from './types';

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

export const easeOf = (garment: Garment) => EASE[garment.fit] + (garment.kind === 'outer' ? 1.8 : 0);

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
  return waist + Math.max(0, bust - waist) * HANG[garment.fit] + EASE[garment.fit] * 0.8 + outer;
}

export function necklineOf(
  body: Body,
  garment: Garment,
  button: ButtonState,
): { x: number; depth: number; vee: boolean } {
  const { half, height } = body;
  if (garment.neck === 'high') return { x: half.neck + 0.8, depth: height * 0.006, vee: false };
  if (garment.neck === 'bare') {
    // Straight across, just above the bust.
    const depth = body.y.bust - height * 0.028 - (body.y.neck + height * 0.006);
    return { x: half.bust + easeOf(garment), depth, vee: false };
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
  const shoulderX = strap ? Math.min(half.shoulder * 0.74, neckX + 5) : half.shoulder - 1.4;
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
  const share = Math.min(1, Math.max(0, (hemY - y.waist) / (y.hip - y.waist)));
  return Math.max(waistX + (half.hip + easeOf(garment) * 0.7 - waistX) * share, waistX * 0.97);
}

function sleeveOf(body: Body, garment: Garment): string | undefined {
  if (garment.sleeve === 'none') return undefined;
  const ease = EASE[garment.fit] * 0.55 + (garment.kind === 'outer' ? 1.3 : 0.5);
  const long = garment.sleeve === 'long';
  const [shoulder, , elbow] = body.arm;
  const reach = garment.fit === 'loose' ? 0.85 : 0.6;
  const line = long ? [...body.arm] : cutAt(body.arm, shoulder.y + (elbow.y - shoulder.y) * reach);
  if (garment.neck === 'bare') {
    // Off the shoulders, the sleeve starts level with the top of the bodice.
    const level = body.y.neck + body.height * 0.006 + necklineOf(body, garment, 'closed').depth;
    const above = cutAt(line, level);
    line.splice(0, above.length - 1, above[above.length - 1]);
  }
  const last = line.length - 1;
  const flare = long ? 0.2 : 1;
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
  if (garment.kind === 'dress') return body.height * ({ short: 0.655, regular: 0.8, long: 0.925 }[garment.length] - 1);
  if (tucked) return body.y.waist + 4;
  return body.height * ({ short: 0.42, regular: 0.5, long: 0.58 }[garment.length] - 1);
}

export function skirtHalf(body: Body, garment: Garment, hemY: number): number {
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
  if (garment.neck) return undefined;
  const root = [p(neck.x - 1.4, top - 2.2, true), p(neck.x + 1.3, top + 0.2, true)];
  if (garment.kind === 'outer') {
    const meet = button === 'open' ? p(body.half.bust * 0.3, body.y.bust + 1, true) : p(0, top + neck.depth, true);
    return smooth([...root, p(neck.x + 3.6, top + neck.depth * 0.5, true), meet]);
  }
  if (garment.kind !== 'shirt') return undefined;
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
  const bare = garment.neck === 'bare';
  const hemY = topHem(body, garment, tucked);
  const neck = necklineOf(body, garment, button);
  const top = y.neck + height * 0.006;
  const neckLow = top + neck.depth;
  const side = sideOf(body, garment, hemY, neck.x);
  const hemHalf = dress ? skirtHalf(body, garment, hemY) : hemHalfOf(body, garment, hemY);
  const waistX = waistOf(body, garment);
  if (dress) side.push(p(half.hip + easeOf(garment), y.hip));

  const drawing: GarmentDrawing = {
    trunk: [],
    sleeve: sleeveOf(body, garment),
    lines: [],
    buttons: [],
    collar: collarOf(body, garment, button, neck),
    // Full length even when tucked in, so a photo is hidden by the waistband instead of squashed.
    // A photo of a high collar or hood reaches further up than the neckline.
    box: {
      top: { usual: top, high: top - height * 0.028, bare: neckLow }[garment.neck ?? 'usual'],
      bottom: topHem(body, garment, false) + 1,
      half: dress ? hemHalf : half.bust + easeOf(garment),
    },
  };

  if (button === 'open' && garment.buttons && !dress) {
    Object.assign(drawing, openPanels(body, side, hemHalf, hemY));
  } else {
    const start = neck.vee ? [p(0, neckLow, true)] : [p(0, neckLow), p(neck.x * 0.72, top + neck.depth * 0.62)];
    const upper = bare
      ? [p(0, neckLow, true), p(neck.x, neckLow, true), ...side.filter((point) => point.y > neckLow + 1)]
      : [...start, ...side];
    const outline = [...upper, p(hemHalf, hemY, true), p(0, hemY + (dress ? 1.4 : 0.8))];
    drawing.trunk.push(smooth(mirrored(outline)));
    if (garment.buttons) {
      drawing.lines.push(`M0 ${neckLow}L0 ${hemY}`);
      for (let at = neckLow + 2; at < hemY - 2; at += height * 0.047) drawing.buttons.push(p(0, at));
    }
  }

  if (dress) {
    drawing.lines.push(...folds(waistX * 0.85, y.waist + 3, hemHalf * 0.9, hemY, garment.fit === 'slim' ? 2 : 4));
  } else {
    drawing.lines.push(
      `M${waistX * 0.95} ${y.waist - 5}Q${waistX * 0.7} ${y.waist - 2} ${waistX * 0.5} ${y.waist - 1}`,
      `M${-waistX * 0.95} ${y.waist - 7}Q${-waistX * 0.7} ${y.waist - 3} ${-waistX * 0.45} ${y.waist - 3}`,
    );
  }
  if (garment.kind === 'knit' && !tucked) {
    drawing.lines.push(`M${-hemHalf} ${hemY - 3}Q0 ${hemY - 2} ${hemHalf} ${hemY - 3}`);
  }
  return drawing;
}

export function drawSkirt(body: Body, garment: Garment): GarmentDrawing {
  const { y, half, height } = body;
  const top = y.waist + 0.6;
  const waistX = half.waist + 0.9;
  const ease = EASE[garment.fit] * 0.6 + 0.3;
  const hemY = height * ({ short: 0.63, regular: 0.8, long: 0.925 }[garment.length] - 1);
  const hem = skirtHalf(body, garment, hemY);
  const outline = mirrored([
    p(0, top),
    p(waistX, top, true),
    p((waistX + half.hip + ease) / 2 + 1, (top + y.hip) / 2 - 1),
    p(half.hip + ease, y.hip),
    p(hem, hemY, true),
    p(0, hemY + 1.6),
  ]);
  const pleats = { slim: 0, regular: 3, loose: 9 }[garment.fit];
  return {
    trunk: [smooth(outline)],
    lines: [`M${-waistX} ${top + 3}L${waistX} ${top + 3}`, ...folds(waistX, top + 3, hem, hemY + 0.6, pleats)],
    buttons: [],
    box: { top, bottom: hemY + 1.6, half: hem },
  };
}

/** Centre line and half widths of one trouser leg, from mid-thigh to the hem. */
export function trouserLegs(body: Body, garment: Garment) {
  const { height, leg } = body;
  const reach =
    garment.kind === 'shorts'
      ? { short: 0.6, regular: 0.66, long: 0.71 }
      : { short: 0.88, regular: 0.955, long: 0.975 };
  const hemY = height * (reach[garment.length] - 1);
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
