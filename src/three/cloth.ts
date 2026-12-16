import * as THREE from 'three';
import { shade } from '../color';
import { drawBottom, drawTop, shownPhoto } from '../shapes';
import type { Garment } from '../types';
import { photoCloth, type PhotoCloth } from './photoCloth';
import { reliefOf, seamsOf, type ReliefJob, type Side } from './relief';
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
  /** Where the whole photo lies on the flat garment, in the 2D drawing's centimetres. */
  x: number;
  y: number;
  width: number;
  height: number;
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

  if (cut.garment.sleeve === 'none' && cut.garment.neck !== 'bare') {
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

/** A photo already shows its own creases, so only a little is added. */
const PHOTO_SHARE = 0.35;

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
const MOST_STRETCH = 1.12;

/** The photo's cloth and its place, or nothing when the garment is shown in its plain colour. */
export async function fabricOf({ garment, body, button, tucked, upper }: ClothJob): Promise<Fabric | undefined> {
  const shown = shownPhoto(garment);
  if (!shown) return undefined;
  const photo = await photoCloth(shown);
  const { box } = upper ? drawTop(body, garment, button, tucked) : drawBottom(body, garment);
  const height = box.bottom - box.top + 3;
  const full = (box.half * 2) / Math.max(0.2, shown.right - shown.left);
  // Cloth that was drawn in at the waist would be pulled wide across the chest.
  const width = Math.min(full, (height * MOST_STRETCH * photo.front.width) / photo.front.height);
  return { photo, x: (-(shown.left + shown.right) / 2) * width, y: box.top - 1.5, width, height };
}

/** Front and back of a garment's trunk. */
export function trunkCloth(job: ClothJob, fabric?: Fabric, cut?: Cut, edges: Trims['edges'] = []): [Cloth, Cloth] {
  const { garment, area } = job;
  const paint = (side: Side): Cloth => {
    const { canvas, pen } = canvasFor(area);
    const front = side === 'front';
    paintCloth(pen, garment, area, fabric);
    if (front && fabric) {
      pen.drawImage(fabric.photo.front, fabric.x, fabric.y, fabric.width, fabric.height);
    } else {
      paintStitches(pen, { ...job, side });
    }
    const normal = lay(pen, { ...job, side }, front && fabric ? PHOTO_SHARE : 1);
    if (front) paintEdges(pen, edges);
    if (cut) cutOpenings(pen, cut, area, front);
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
