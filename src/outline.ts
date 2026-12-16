import { buildBody, clamp } from './body';
import { DEFAULT_PROFILE } from './data';
import { curve, lineAt } from './geometry';
import type { Garment, Kind, PhotoOutline, Track } from './types';

/*
 * Reads the cut of a garment from its outline in a photo: how long it is, how it widens, how far the sleeves reach.
 * A photo has no scale, so everything is measured against the width of the garment itself.
 */

const ROWS = 32;

type Run = [from: number, to: number];
type Row = PhotoOutline['rows'][number];

/** Stretches of cloth in one row. Slits narrower than `bridge` are stepped over. */
function runsOf(mask: Uint8Array, width: number, y: number, bridge: number): Run[] {
  const runs: Run[] = [];
  for (let x = 0; x < width; x++) {
    if (mask[y * width + x]) continue;
    const last = runs[runs.length - 1];
    if (last && x - last[1] <= bridge) last[1] = x;
    else runs.push([x, x]);
  }
  return runs.filter(([from, to]) => to - from >= bridge);
}

const sizeOf = ([from, to]: Run) => to - from;

/** The trunk in one row: outer edges, and the gap between two legs or the sides of an open front. */
function trunkIn(runs: Run[], middle: number): Row | undefined {
  // Two stretches of about the same size belong together; an arm next to the body is much narrower.
  const pairs = runs.slice(1).flatMap((right, i): { row: Row; off: number }[] => {
    const left = runs[i];
    const [small, large] = [sizeOf(left), sizeOf(right)].sort((a, b) => a - b);
    const gap = right[0] - left[1];
    const off = Math.abs((right[0] + left[1]) / 2 - middle);
    if (large > small * 2.2 || gap > small * 2 || off > small + gap) return [];
    return [{ row: [left[0], left[1], right[0], right[1]], off }];
  });
  if (pairs.length > 0) return pairs.sort((a, b) => a.off - b.off)[0].row;
  const around =
    runs.find(([from, to]) => from <= middle && to >= middle) ?? [...runs].sort((a, b) => sizeOf(b) - sizeOf(a))[0];
  if (!around) return undefined;
  const centre = (around[0] + around[1]) / 2;
  return [around[0], centre, centre, around[1]];
}

const medianOf = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;

/** Length of one sleeve: from the top of the shoulder to its furthest point, read from the top down. */
function reachOf(mask: Uint8Array, width: number, height: number, edge: number, side: 1 | -1): number {
  const cloth = (x: number, y: number) => x >= 0 && x < width && !mask[y * width + x];
  const seam = Math.round(Math.min(width - 2, Math.max(1, edge - side * width * 0.015)));
  let top = 0;
  while (top < height * 0.5 && !cloth(seam, top)) top++;
  let reach = 0;
  let begun = false;
  for (let y = 0; y < height * 0.92; y += 2) {
    let last = -1;
    for (let x = Math.round(edge + side * width * 0.03); x >= 0 && x < width; x += side) if (cloth(x, y)) last = x;
    if (last < 0) {
      if (begun || y > height * 0.45) break;
      continue;
    }
    begun = true;
    reach = Math.max(reach, Math.hypot(last - edge, y - top));
  }
  return reach;
}

/**
 * Outline of a garment that fills its picture. `mask` is 1 outside the cloth; `left` and `right` are the usual trunk
 * edges as shares of the width.
 */
export function readOutline(
  mask: Uint8Array,
  width: number,
  height: number,
  { left, right }: { left: number; right: number },
): PhotoOutline {
  const middle = right - left > 0.35 ? ((left + right) / 2) * width : width / 2;
  const found = Array.from({ length: ROWS }, (_, row) => {
    const y = Math.min(height - 1, Math.floor(((row + 0.5) / ROWS) * height));
    return trunkIn(runsOf(mask, width, y, Math.max(2, width * 0.015)), middle);
  });

  // From the lower part outwards: a sudden step to the side is a sleeve or a hand, not the trunk.
  const START = Math.round(ROWS * 0.7);
  const usual: Row = [left * width, middle, middle, right * width];
  const first = found[START] ?? usual;
  const span = Math.max(1, first[3] - first[0]);
  const rows = found.map(() => first);
  const follow = (step: 1 | -1, jump: number) => {
    let last = first;
    let held = [false, false];
    for (let row = START; row >= 0 && row < ROWS; row += step) {
      const next = found[row];
      if (next) {
        const out = [last[0] - next[0] > jump * span, next[3] - last[3] > jump * span];
        // Above the armholes the trunk keeps its width; below a hand it comes back.
        held = step > 0 ? out : [held[0] || out[0], held[1] || out[1]];
        last = [held[0] ? last[0] : next[0], next[1], next[2], held[1] ? last[3] : next[3]];
      }
      rows[row] = last;
    }
  };
  follow(1, 0.12);
  follow(-1, 0.07);
  // One ragged row is the cut-out, not the garment.
  const even = rows.map((_, i) => {
    const near = rows.slice(Math.max(0, i - 2), i + 3);
    return [0, 1, 2, 3].map((k) => medianOf(near.map((row) => row[k]))) as Row;
  });
  const lower = even.slice(Math.round(ROWS * 0.5), Math.round(ROWS * 0.9));
  const [from, to] = [0, 3].map((k) => medianOf(lower.map((row) => row[k])));
  const reach = Math.max(reachOf(mask, width, height, from, -1), reachOf(mask, width, height, to, 1));

  const share = (value: number) => Math.round((value / width) * 1000) / 1000;
  return {
    aspect: height / width,
    rows: even.map((row) => row.map(share) as Row),
    sleeve: reach / Math.max(1, to - from),
  };
}

const BODY = buildBody(DEFAULT_PROFILE);

/** Lies flat or is worn, and a photo does not say which: the truth is usually in between. */
const CHEST = 2 * (BODY.half.bust + 2) * 1.16;

const rowAt = (outline: PhotoOutline, share: number) =>
  outline.rows[Math.min(ROWS - 1, Math.max(0, Math.floor(share * ROWS)))];
const widthAt = (outline: PhotoOutline, share: number) => {
  const [left, , , right] = rowAt(outline, share);
  return Math.max(0.05, right - left);
};
const shareOfHeight = (y: number) => 1 + y / BODY.height;

type Cut = Partial<Pick<Garment, 'sleeve' | 'shape'>>;

/** Length in cm and cm per width of the photo, for garments that hang from the waist. */
function hanging(outline: PhotoOutline): { length: number; scale: number } {
  const { y, half } = BODY;
  const drop = y.hip - y.waist;
  let hip = 0.3;
  let scale = 1;
  let length = 1;
  for (let turn = 0; turn < 4; turn++) {
    const byHip = (2 * half.hip * 1.06) / widthAt(outline, hip);
    const byWaist = (2 * (half.waist + 1)) / widthAt(outline, 0.04);
    // A gathered skirt is much wider than the hips inside it, so there the waistband is the better measure.
    scale = Math.max(byHip, byWaist * 0.86);
    length = outline.aspect * scale;
    hip = clamp(drop / length, 0.08, 0.7);
  }
  return { length, scale };
}

const SPOTS = [0, 0.25, 0.5, 0.75, 1];

/** Half widths from the hips to the hem against the hips, for the rows between two shares of the photo. */
const skirtFrom = (outline: PhotoOutline, scale: number, hip: number): Track =>
  SPOTS.map((spot) => {
    const wide = (widthAt(outline, hip + (0.94 - hip) * spot) * scale) / (2 * BODY.half.hip);
    return [spot, clamp(wide, spot === 0 ? 1.02 : 0.86, 2.6)];
  });

function skirtCut(outline: PhotoOutline): Cut {
  const { y } = BODY;
  const { length, scale } = hanging(outline);
  const skirt = skirtFrom(outline, scale, clamp((y.hip - y.waist) / length, 0.08, 0.7));
  const full = skirt[skirt.length - 1][1] - 1;
  return {
    shape: {
      hem: clamp(shareOfHeight(y.waist + length), 0.57, 0.95),
      skirt,
      folds: full > 0.25 ? [11, 0.035] : [5, 0.012],
    },
  };
}

function legsCut(outline: PhotoOutline, kind: Kind): Cut {
  const { y, leg } = BODY;
  const { length, scale: close } = hanging(outline);
  const limits = kind === 'shorts' ? [0.555, 0.78] : [0.74, 0.975];
  const read = clamp(shareOfHeight(y.waist + length), limits[0], limits[1]);
  // Wide trousers look short next to their own hips, and most trousers do reach the ankle.
  const full = kind === 'trousers' && read > 0.83;
  const hem = full ? Math.max(read, 0.955) : read;
  const scale = full ? Math.max(close, (BODY.height * (hem - 1) - y.waist) / outline.aspect) : close;
  const end = BODY.height * (hem - 1);
  const crotch = clamp((y.crotch - y.waist) / (end - y.waist), 0.1, 0.85);
  const rooms: Track = [0.12, 0.35, 0.55, 0.75, 1].map((spot) => {
    const row = rowAt(outline, Math.min(0.97, crotch + (1 - crotch) * spot));
    const wide = ((row[3] - row[0] - (row[2] - row[1])) * scale) / 2;
    const at = y.crotch + (end - y.crotch) * spot;
    return [spot, clamp(wide / 2 - lineAt(leg, at).w, 0.6, 12)];
  });
  return { shape: { hem, leg: [[0, Math.min(rooms[0][1], 3.5)], ...rooms.slice(1)] } };
}

/** How far down the arm the sleeves reach, if there is anything to see beside the trunk. */
function sleeveCut(outline: PhotoOutline, cm: number): Cut {
  const { arm } = BODY;
  const share = (outline.sleeve * cm) / (arm[arm.length - 1].y - arm[0].y);
  if (share < 0.14) return {};
  if (share < 0.88) return { sleeve: 'short', shape: { sleeve: clamp(share * 0.8, 0.2, 0.55) } };
  return { sleeve: 'long' };
}

/** Width of the trunk without sleeves, and whether arms hang in front of its sides. */
export function trunkWidth(outline: PhotoOutline): { width: number; arms: boolean } {
  const lower = outline.rows.slice(Math.round(ROWS * 0.5), Math.round(ROWS * 0.9));
  const width = Math.max(0.1, medianOf(lower.map(([left, , , right]) => right - left)));
  return { width, arms: width > 0.85 || (outline.sleeve < 0.1 && width > 0.6) };
}

function topCut(outline: PhotoOutline, kind: Kind): Cut {
  const { y, half, height } = BODY;
  const { width, arms } = trunkWidth(outline);
  const usually = kind === 'shirt' || kind === 'knit' || kind === 'outer';
  // With the arms down, the whole width is the body with a sleeve on either side.
  const scale = arms && usually ? (half.bust * 2 + 20) / width : CHEST / width;
  const length = outline.aspect * scale;
  const { sleeve, shape } = arms ? {} : sleeveCut(outline, CHEST);
  const flare = ((widthAt(outline, 0.95) - width) * scale) / 2;
  const read = shareOfHeight(y.neck + length - height * 0.01);
  // Below the hips a large garment only looks long because it is wide as well.
  const hem = read > 0.53 && kind !== 'outer' ? 0.53 + (read - 0.53) * 0.65 : read;
  return {
    ...(kind === 'tank' || !sleeve ? {} : { sleeve }),
    shape: {
      ...(kind === 'tank' ? {} : shape),
      hem: clamp(hem, arms ? 0.45 : 0.39, kind === 'outer' ? 0.82 : 0.62),
      ...(flare > 3 ? { flare: Math.min(7, flare) } : {}),
    },
  };
}

function dressCut(outline: PhotoOutline): Cut {
  const { y, half, height } = BODY;
  // Read at the chest: further down the skirt has already begun.
  const bust = widthAt(outline, 0.2);
  const cm = 2 * (half.bust + 2) * 1.06;
  const scale = cm / bust;
  const length = clamp(outline.aspect * scale, height * 0.42, height * 0.8);
  const at = (level: number) => clamp((level - y.neck) / length, 0.05, 0.9);
  const waist = (widthAt(outline, at(y.waist)) * scale) / 2;
  const skirt = skirtFrom(outline, scale, at(y.hip));
  const { sleeve, shape } = sleeveCut(outline, cm);
  return {
    ...(sleeve ? { sleeve } : {}),
    shape: {
      ...shape,
      hem: clamp(shareOfHeight(y.neck + length), 0.58, 0.96),
      waist: clamp(1 - (waist - half.waist - 2) / (half.bust - half.waist), 0, 1),
      skirt,
      folds: skirt[skirt.length - 1][1] > 1.25 ? [11, 0.035] : [6, 0.012],
    },
  };
}

/** The cut a photo shows when it is worn as this kind of garment. */
export function cutFromPhoto(outline: PhotoOutline | undefined, kind: Kind): Cut {
  if (!outline) return {};
  if (kind === 'skirt') return skirtCut(outline);
  if (kind === 'trousers' || kind === 'shorts') return legsCut(outline, kind);
  return kind === 'dress' ? dressCut(outline) : topCut(outline, kind);
}

/** Straight line through values that may be far off here and there. */
function lineThrough(values: number[]): (at: number) => number {
  const slopes = values.flatMap((a, i) => values.slice(i + 1).map((b, k) => (b - a) / (k + 1)));
  const slope = medianOf(slopes);
  const start = medianOf(values.map((value, i) => value - slope * i));
  return (at) => start + slope * at;
}

/**
 * Outline values at any height, without steps between the rows. A top is cut straight, so its edges are too: following
 * every bend of a body or a hand would pull its pattern out of line.
 */
export function smoothOutline({ rows }: PhotoOutline, straight: boolean): (share: number) => Row {
  if (straight) {
    const lower = rows.slice(Math.round(ROWS * 0.3));
    const [left, right] = [0, 3].map((k) => lineThrough(lower.map((row) => row[k])));
    return (share) => {
      const at = clamp(share, 0.3, 1) * rows.length - Math.round(ROWS * 0.3) - 0.5;
      const middle = (left(at) + right(at)) / 2;
      return [left(at), middle, middle, right(at)];
    };
  }
  const centre = lineThrough(rows.map(([left, , , right]) => (left + right) / 2));
  const even = rows.map((_, i) => {
    const near = [-3, -2, -1, 0, 1, 2, 3].map((step) => rows[clamp(i + step, 0, rows.length - 1)]);
    return [0, 1, 2, 3].map((k) => near.reduce((sum, row) => sum + row[k], 0) / near.length);
  });
  const tracks = [0, 1, 2, 3].map((k) =>
    curve(even.map((row, i): [number, number] => [(i + 0.5) / rows.length, row[k]])),
  );
  return (share) => {
    const [left, gapFrom, gapTo, right] = tracks.map((track) => track(clamp(share, 0, 1)));
    if (gapTo - gapFrom > 0.01) return [left, gapFrom, gapTo, right];
    const [middle, half] = [centre(share * rows.length - 0.5), (right - left) / 2];
    return [middle - half, middle, middle, middle + half];
  };
}
