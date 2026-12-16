import * as THREE from 'three';
import { shade } from '../color';
import { drawBottom, drawTop, has, isBare, necklineOf, shownPhoto } from '../shapes';
import type { Garment } from '../types';
import { smoothOutline, trunkWidth } from '../outline';
import { photoCloth, type PhotoCloth } from './photoCloth';
import { detailLines, reliefOf, seamsOf, type ReliefJob, type Side } from './relief';
import { pointAt, type Solid } from './solid';
import { armhole, backEdge, frontEdge, type Cut, type Trims } from './trims';

/** Area of the flat garment that a texture covers, in cm with y up. */
export interface Area {
  half: number;
  top: number;
  bottom: number;
}

const MOST_PIXELS = 1024;

/** Canvas whose units are the 2D drawing's centimetres, so its paths can be reused as they are. */
function canvasFor(area: Area, most = MOST_PIXELS): { canvas: HTMLCanvasElement; pen: CanvasRenderingContext2D } {
  const width = area.half * 2;
  const height = area.top - area.bottom;
  const scale = most / Math.max(width, height);
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(width * scale);
  canvas.height = Math.ceil(height * scale);
  const pen = canvas.getContext('2d') as CanvasRenderingContext2D;
  pen.setTransform(
    canvas.width / width,
    0,
    0,
    canvas.height / height,
    canvas.width / 2,
    (area.top * canvas.height) / height,
  );
  return { canvas, pen };
}

/** The photo's own cloth, at the size it has on the figure. */
export interface Fabric {
  photo: PhotoCloth;
  /** Size of the whole photo on the garment, in cm. */
  width: number;
  height: number;
  /** The place in the photo that belongs to a place on the flat garment, both with y down, in cm and pixels. */
  at: (x: number, y: number) => [number, number];
  /** How much of the photo is seen at a height, from 0 to 1. Plain cloth takes the place of its flat collar. */
  from: (y: number) => number;
}

function paintCloth(pen: CanvasRenderingContext2D, garment: Garment, area: Area, fabric?: Fabric) {
  const { half, top, bottom } = area;
  if (fabric) {
    const { swatch, share } = fabric.photo;
    const print = pen.createPattern(swatch, 'repeat') as CanvasPattern;
    const [across, down] = [
      (fabric.width * share.width) / swatch.width,
      (fabric.height * share.height) / swatch.height,
    ];
    print.setTransform(new DOMMatrix([across, 0, 0, down, 0, -top]));
    pen.fillStyle = print;
    pen.fillRect(-half, -top, half * 2, top - bottom);
    return;
  }
  const { pattern, color, accent } = garment;
  pen.fillStyle = color;
  pen.fillRect(-half, -top, half * 2, top - bottom);
  pen.fillStyle = accent;
  if (pattern === 'stripe') {
    for (let x = 0; x < half; x += 3.4) {
      pen.fillRect(x, -top, 1, top - bottom);
      if (x > 0) pen.fillRect(-x, -top, 1, top - bottom);
    }
  }
  if (pattern === 'breton') {
    for (let y = -top + 2; y < -bottom; y += 4.2) pen.fillRect(-half, y, half * 2, 1.5);
  }
  if (pattern === 'dot') {
    for (let row = 0, y = -top; y < -bottom; row++, y += 2.8) {
      for (let x = -Math.ceil(half / 5.6) * 5.6 + (row % 2 ? 2.8 : 0); x < half; x += 5.6) {
        pen.beginPath();
        pen.arc(x, y, 0.75, 0, Math.PI * 2);
        pen.fill();
      }
    }
  }
  if (pattern === 'check') {
    pen.globalAlpha = 0.6;
    for (let x = -half; x < half; x += 8) pen.fillRect(x, -top, 2.4, top - bottom);
    for (let y = -top; y < -bottom; y += 8) pen.fillRect(-half, y, half * 2, 2.4);
  }
  if (pattern === 'denim') {
    pen.globalAlpha = 0.28;
    pen.strokeStyle = accent;
    pen.lineWidth = 0.16;
    const span = top - bottom;
    for (let x = -half - span; x < half; x += 0.5) {
      pen.beginPath();
      pen.moveTo(x, -bottom);
      pen.lineTo(x + span, -top);
      pen.stroke();
    }
  }
  if (garment.kind === 'knit') {
    pen.globalAlpha = 0.1;
    pen.fillStyle = '#000';
    for (let x = -half; x < half; x += 0.9) pen.fillRect(x, -top, 0.3, top - bottom);
  }
  pen.globalAlpha = 1;
}

/** Belts, zips and the edge of a wrapped front. */
function paintDetails(pen: CanvasRenderingContext2D, job: ReliefJob) {
  const { garment, body, area, side, upper, button } = job;
  const { half, bottom, top } = area;
  const dark = shade(garment.color, -0.42);
  if (side === 'sleeve') return;
  pen.save();
  if (has(garment, 'belt') && upper) {
    const y = body.y.waist;
    pen.fillStyle = shade(garment.color, -0.22);
    pen.fillRect(-half, y - 2.1, half * 2, 4.2);
    if (side === 'front') {
      pen.strokeStyle = '#8a7a5c';
      pen.lineWidth = 0.6;
      pen.strokeRect(-2.6, y - 2.5, 5.2, 5);
    }
  }
  if (side === 'front') {
    const low = body.y.neck + body.height * 0.006 + necklineOf(body, garment, button).depth;
    const zip = (line: [number, number][]) => {
      for (const [color, width] of [
        [dark, 1.7],
        ['#9a9da1', 0.55],
      ] as const) {
        pen.strokeStyle = color;
        pen.lineWidth = width;
        pen.beginPath();
        line.forEach(([x, y]) => pen.lineTo(x, y));
        pen.stroke();
      }
    };
    if (has(garment, 'zip') && button !== 'open')
      zip([
        [0, upper ? low - 2 : -top],
        [0, -bottom],
      ]);
    if (has(garment, 'biker') && button !== 'open')
      zip([
        [body.half.bust * 0.52, low - 6],
        [body.half.waist * 0.16, -bottom],
      ]);
    const { wrap } = detailLines(job);
    if (wrap) {
      for (const [width, alpha] of [
        [2.6, 0.1],
        [1.2, 0.16],
        [0.3, 0.5],
      ]) {
        pen.globalAlpha = alpha;
        pen.strokeStyle = dark;
        pen.lineWidth = width;
        pen.beginPath();
        wrap.forEach(([x, y]) => pen.lineTo(x, -y));
        pen.stroke();
      }
    }
  }
  pen.restore();
}

/** Opens a slit in the front of a skirt. */
function cutSlit(pen: CanvasRenderingContext2D, job: ReliefJob) {
  const { slit } = detailLines(job);
  if (!slit) return;
  pen.save();
  pen.globalCompositeOperation = 'destination-out';
  pen.beginPath();
  slit.forEach(([x, y]) => pen.lineTo(x, -y));
  pen.fill();
  pen.restore();
}

/** Lines of small stitches along the seams. */
function paintStitches(pen: CanvasRenderingContext2D, job: ReliefJob) {
  const { garment } = job;
  const jeans = garment.pattern === 'denim';
  pen.save();
  pen.strokeStyle = jeans ? '#b98a4e' : shade(garment.color, -0.34);
  pen.globalAlpha = jeans ? 0.8 : 0.5;
  pen.lineWidth = jeans ? 0.17 : 0.13;
  pen.setLineDash([0.36, 0.14]);
  for (const line of seamsOf(job)) {
    pen.beginPath();
    line.forEach(([x, y]) => pen.lineTo(x, -y));
    pen.stroke();
  }
  pen.restore();
}

/** Soft shadow where a collar or lapel rests on the cloth. */
function paintEdges(pen: CanvasRenderingContext2D, edges: Trims['edges']) {
  pen.save();
  pen.strokeStyle = '#000';
  pen.lineJoin = 'round';
  for (const [width, alpha] of [
    [3.4, 0.06],
    [2.2, 0.08],
    [1.1, 0.12],
  ]) {
    pen.lineWidth = width;
    pen.globalAlpha = alpha;
    for (const side of [1, -1]) {
      for (const edge of edges) {
        pen.beginPath();
        edge.forEach(([x, y]) => pen.lineTo(side * x, -y));
        pen.stroke();
      }
    }
  }
  pen.restore();
}

/** Cuts the neck, armholes and front opening out of the cloth. */
function cutOpenings(pen: CanvasRenderingContext2D, cut: Cut, area: Area, front: boolean) {
  const path = front ? frontEdge(cut) : backEdge(cut);
  const above = area.top + 2;
  const open = path[path.length - 1][0] > 1;
  if (open) path.push([path[path.length - 1][0], area.bottom - 1]);
  pen.save();
  pen.globalCompositeOperation = 'destination-out';
  pen.fillStyle = '#000';
  pen.beginPath();
  pen.moveTo(path[0][0], -above);
  path.forEach(([x, y]) => pen.lineTo(x, -y));
  [...path].reverse().forEach(([x, y]) => pen.lineTo(-x, -y));
  pen.lineTo(-path[0][0], -above);
  pen.fill();

  if (cut.garment.sleeve === 'none' && !isBare(cut.garment)) {
    const edge = armhole(cut);
    const pit = -edge[edge.length - 1][1];
    for (const side of [1, -1]) {
      pen.beginPath();
      edge.forEach(([x, y]) => pen.lineTo(side * x, -y));
      pen.lineTo(side * (area.half + 2), pit);
      pen.lineTo(side * (area.half + 2), -above);
      pen.fill();
    }
  }
  pen.restore();
}

function textureOf(canvas: HTMLCanvasElement): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/** Colour and relief of one side of a garment. */
export interface Cloth {
  map: THREE.CanvasTexture;
  normal: THREE.CanvasTexture;
}

/** A photo brings its own creases, so only part of the usual ones is added. */
const PHOTO_SHARE = 0.5;
/** Depth in cm of a crease that is twice as dark as the cloth around it. */
const PHOTO_DEPTH = 1.1;

function lay(pen: CanvasRenderingContext2D, job: ReliefJob, strength = 1): THREE.CanvasTexture {
  const { half, top, bottom } = job.area;
  const relief = reliefOf(job, strength);
  pen.globalCompositeOperation = 'multiply';
  pen.drawImage(relief.shade, -half, -top, half * 2, top - bottom);
  pen.globalCompositeOperation = 'source-over';
  return relief.normal;
}

export type ClothJob = Omit<ReliefJob, 'side'>;

/** A print may be stretched sideways by this much before it looks wrong. */
const MOST_STRETCH = 1.25;

/** Beyond the edge of the cloth it goes on as in a mirror. */
function fold(value: number, from: number, to: number): number {
  const span = Math.max(1e-3, to - from);
  const turn = (((value - from) % (span * 2)) + span * 2) % (span * 2);
  return from + (turn > span ? span * 2 - turn : turn);
}

/** The photo's own collar or neckline, which the figure has in three dimensions. */
function neckRows({ garment, body, button, upper }: ClothJob): number {
  if (!upper || isBare(garment)) return 0;
  if (garment.kind === 'dress' && garment.neck === undefined) return 4;
  const { depth } = necklineOf(body, garment, 'closed');
  const style = garment.neck ?? { shirt: 'collar', outer: 'lapel' }[garment.kind as 'shirt' | 'outer'];
  if (style === 'collar') return 11;
  if (style === 'lapel') return necklineOf(body, garment, button).depth + 2;
  return style === 'high' || style === 'hood' ? 3 : depth + 2.5;
}

/** Lays the photo on the garment row by row, so its edges meet the side seams whatever the cut is. */
function register(
  job: ClothJob,
  photo: PhotoCloth,
  trunk: Solid,
  paired: boolean,
  box: { top: number; bottom: number },
) {
  const { body, upper, garment } = job;
  const { width, height } = photo.front;
  const edges = smoothOutline(photo.outline, upper && garment.kind !== 'dress');
  // Arms that hang in front of a jacket hide its sides, and are not part of its front.
  const aside = upper && garment.sleeve === 'long' && trunkWidth(photo.outline).arms ? 0.17 : 0;
  const outline = (share: number) => {
    const [left, gapFrom, gapTo, right] = edges(share);
    return [left + (right - left) * aside, gapFrom, gapTo, right - (right - left) * aside];
  };
  const tall = box.bottom - box.top;
  const down = tall / height;
  const level = (y: number) => -Math.min(trunk.to, Math.max(trunk.from, -y));
  const outer = (y: number) => pointAt(trunk, -level(y), 0).flat;
  const inner = (y: number) => Math.max(0, pointAt(trunk, -level(y), Math.PI).flat);
  /** Half width of the cloth in the photo, in pixels. */
  const halfAt = (share: number) => {
    const [left, , , right] = outline(share);
    return Math.max(4, ((right - left) / 2) * width);
  };
  const from = upper ? body.y.bust : body.y.hip;
  const spots = Array.from({ length: 9 }, (_, i) => from + ((box.bottom - 2 - from) * i) / 8);
  const ratios = spots.map((y) => outer(y) / halfAt((y - box.top) / tall)).sort((a, b) => a - b);
  const usual = Math.min(down * MOST_STRETCH, Math.max(down / MOST_STRETCH, ratios[4]));
  // Plain cloth simply covers the photo's own collar; a print goes on as in a mirror.
  const neck = photo.relief ? 0 : neckRows(job);
  const rows = new Map<
    number,
    { share: number; left: number; right: number; middle: number; scale: number; legs: number[] }
  >();
  const rowAt = (y: number) => {
    const slot = Math.round(y * 4);
    const known = rows.get(slot);
    if (known) return known;
    const below = y - box.top < neck ? box.top + neck * 2 - (y - box.top) : y;
    const share = Math.min(0.995, Math.max(0.005, (below - box.top) / tall));
    const [left, gapFrom, gapTo, right] = outline(share).map((value) => value * width);
    const ratio = outer(Math.max(y, from)) / halfAt((Math.max(below, from) - box.top) / tall);
    const scale = Math.min(usual * 1.2, Math.max(usual * 0.84, ratio));
    const row = {
      share,
      left,
      right,
      middle: (left + right) / 2,
      scale,
      legs: [left, gapFrom, gapTo, right, inner(y), outer(y)],
    };
    rows.set(slot, row);
    return row;
  };
  const EDGE = width * 0.012;
  return (x: number, y: number): [number, number] => {
    const row = rowAt(y);
    const v = row.share * (height - 1);
    if (paired) {
      const [left, gapFrom, gapTo, right, inside, outside] = row.legs;
      const t = Math.min(1, Math.max(0, (Math.abs(x) - inside) / Math.max(1, outside - inside)));
      return [
        x > 0 ? gapTo + EDGE + t * (right - gapTo - EDGE * 2) : gapFrom - EDGE - t * (gapFrom - left - EDGE * 2),
        v,
      ];
    }
    return [fold(row.middle + x / row.scale, row.left + EDGE, row.right - EDGE), v];
  };
}

/** Copies the photo onto the texture through its register. */
function paintPhoto(canvas: HTMLCanvasElement, pen: CanvasRenderingContext2D, area: Area, { photo, at, from }: Fabric) {
  const { data, width, height } = photo.front;
  const layer = document.createElement('canvas');
  layer.width = canvas.width;
  layer.height = canvas.height;
  const image = pen.createImageData(canvas.width, canvas.height);
  const [across, down] = [(area.half * 2) / canvas.width, (area.top - area.bottom) / canvas.height];
  for (let j = 0; j < canvas.height; j++) {
    const y = (j + 0.5) * down - area.top;
    const seen = 255 * from(y);
    for (let i = 0; i < canvas.width; i++) {
      const [u, v] = at((i + 0.5) * across - area.half, y);
      const [x, row] = [
        Math.min(width - 2, Math.max(0, Math.floor(u))),
        Math.min(height - 2, Math.max(0, Math.floor(v))),
      ];
      const [over, under] = [Math.min(1, Math.max(0, u - x)), Math.min(1, Math.max(0, v - row))];
      const a = (row * width + x) * 4;
      const b = a + width * 4;
      const to = (j * canvas.width + i) * 4;
      for (let c = 0; c < 3; c++) {
        image.data[to + c] =
          (data[a + c] * (1 - over) + data[a + 4 + c] * over) * (1 - under) +
          (data[b + c] * (1 - over) + data[b + 4 + c] * over) * under;
      }
      image.data[to + 3] = seen;
    }
  }
  (layer.getContext('2d') as CanvasRenderingContext2D).putImageData(image, 0, 0);
  pen.save();
  pen.resetTransform();
  pen.drawImage(layer, 0, 0);
  pen.restore();
}

/** Creases of the photo as heights on the garment. */
function creasesOf({ photo, at, from }: Fabric): ((x: number, y: number) => number) | undefined {
  const { relief, front } = photo;
  if (!relief) return undefined;
  return (x, y) => {
    const [u, v] = at(x, -y);
    return relief[Math.floor(v) * front.width + Math.floor(u)] * PHOTO_DEPTH * from(-y);
  };
}

/** The photo's cloth and its place, or nothing when the garment is shown in its plain colour. */
export async function fabricOf(job: ClothJob, trunk: Solid, paired: boolean): Promise<Fabric | undefined> {
  const { garment, body, button, tucked, upper } = job;
  const shown = shownPhoto(garment);
  if (!shown) return undefined;
  const photo = await photoCloth(shown);
  const { box } = upper ? drawTop(body, garment, button, tucked) : drawBottom(body, garment);
  const height = box.bottom - box.top;
  const rows = photo.relief ? neckRows(job) : 0;
  return {
    photo,
    width: (height * photo.front.width) / photo.front.height,
    height,
    at: register(job, photo, trunk, paired, box),
    from: (y) => (rows > 0 ? Math.min(1, Math.max(0, (y - box.top - rows + 2) / 3)) : 1),
  };
}

/** Front and back of a garment's trunk. */
export function trunkCloth(job: ClothJob, fabric?: Fabric, cut?: Cut, edges: Trims['edges'] = []): [Cloth, Cloth] {
  const { garment, area } = job;
  const paint = (side: Side): Cloth => {
    const { canvas, pen } = canvasFor(area);
    const front = side === 'front';
    paintCloth(pen, garment, area, fabric);
    if (front && fabric) {
      paintPhoto(canvas, pen, area, fabric);
    } else {
      paintDetails(pen, { ...job, side });
      paintStitches(pen, { ...job, side });
    }
    const own = front && fabric && creasesOf(fabric);
    const normal = lay(pen, { ...job, side, own: own || undefined }, front && fabric ? PHOTO_SHARE : 1);
    if (front) paintEdges(pen, edges);
    if (cut) cutOpenings(pen, cut, area, front);
    if (front) cutSlit(pen, { ...job, side });
    return { map: textureOf(canvas), normal };
  };
  return [paint('front'), paint('back')];
}

/** Sleeves are cut from the same cloth; a photo of the front says little more about them. */
export function sleeveCloth(job: ClothJob, fabric?: Fabric): Cloth {
  const { canvas, pen } = canvasFor(job.area, 512);
  const sleeve: ReliefJob = { ...job, side: 'sleeve' };
  paintCloth(pen, job.garment, job.area, fabric);
  paintStitches(pen, sleeve);
  const normal = lay(pen, sleeve);
  return { map: textureOf(canvas), normal };
}

/** Collars and bands carry the pattern of their garment. */
export function trimTexture(garment: Garment, area: Area, fabric?: Fabric): THREE.CanvasTexture {
  const { canvas, pen } = canvasFor(area, 512);
  paintCloth(pen, garment, area, fabric);
  return textureOf(canvas);
}
