import type { Answer, Ask } from './segment.worker';

/** A tap on the picture, as 0..1 of its width and height. */
export interface Tap {
  x: number;
  y: number;
  /** False marks a place that does not belong to the garment. */
  keep: boolean;
}

/** One reading of the picture. Values above zero belong to the garment; the grid covers the longest side. */
export interface Guess {
  values: Float32Array;
  score: number;
}

const SIDE = 1024;
export const MASK_SIDE = 256;
const MEAN = [0.485, 0.456, 0.406];
const SPREAD = [0.229, 0.224, 0.225];

type WithoutId<T> = T extends { id: number } ? Omit<T, 'id'> : never;

let worker: Worker | undefined;
let count = 0;
const waiting = new Map<number, { done: (answer: Answer) => void; fail: (error: Error) => void }>();

function stop(reason: string) {
  worker?.terminate();
  worker = undefined;
  waiting.forEach(({ fail }) => fail(new Error(reason)));
  waiting.clear();
}

function start(): Worker {
  const started = new Worker(new URL('./segment.worker.ts', import.meta.url), { type: 'module' });
  started.onerror = () => stop('The segmentation model could not start');
  started.onmessage = ({ data }: MessageEvent<Answer>) => {
    const job = waiting.get(data.id);
    waiting.delete(data.id);
    if (data.error) {
      job?.fail(new Error(data.error));
      // A failed download stays failed inside the worker, so the next picture starts a new one.
      stop(data.error);
    } else {
      job?.done(data);
    }
  };
  return started;
}

function send(request: WithoutId<Ask>, transfer: Transferable[] = []): Promise<Answer> {
  worker ??= start();
  const target = worker;
  const id = ++count;
  return new Promise((done, fail) => {
    waiting.set(id, { done, fail });
    target.postMessage({ ...request, id }, transfer);
  });
}

/** Reads a picture once; after that every tap is answered quickly. */
export async function openPicture(canvas: HTMLCanvasElement): Promise<void> {
  const scale = SIDE / Math.max(canvas.width, canvas.height);
  const width = Math.round(canvas.width * scale);
  const height = Math.round(canvas.height * scale);
  const square = document.createElement('canvas');
  square.width = SIDE;
  square.height = SIDE;
  const pen = square.getContext('2d', { willReadFrequently: true });
  if (!pen) throw new Error('canvas unavailable');
  pen.drawImage(canvas, 0, 0, width, height);
  const { data } = pen.getImageData(0, 0, SIDE, SIDE);
  const area = SIDE * SIDE;
  const pixels = new Float32Array(area * 3);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * SIDE + x;
      for (let c = 0; c < 3; c++) pixels[c * area + i] = (data[i * 4 + c] / 255 - MEAN[c]) / SPREAD[c];
    }
  }
  const folder = new URL(`${import.meta.env.BASE_URL}models/slimsam/`, document.baseURI).href;
  await send({ type: 'open', pixels, folder }, [pixels.buffer]);
}

/** The model's readings of the taps: usually a detail, a part and the whole. */
export async function cutOut(taps: Tap[], width: number, height: number): Promise<Guess[]> {
  const scale = SIDE / Math.max(width, height);
  const points = new Float32Array(taps.flatMap((tap) => [tap.x * width * scale, tap.y * height * scale]));
  const { masks, scores } = await send({ type: 'cut', points, labels: taps.map((tap) => (tap.keep ? 1 : 0)) });
  if (!masks || !scores) throw new Error('The segmentation model gave no answer');
  const area = MASK_SIDE * MASK_SIDE;
  return scores.map((score, i) => ({ score, values: masks.slice(i * area, (i + 1) * area) }));
}

/**
 * Which reading to show first. The model answers from wide to narrow; the middle one is usually one garment,
 * unless it goes against the taps.
 */
export function bestGuess(guesses: Guess[], taps: Tap[], width: number, height: number): number {
  const scale = MASK_SIDE / Math.max(width, height);
  const wrong = guesses.map(({ values }) => {
    const missed = taps.filter((tap) => {
      const x = Math.min(MASK_SIDE - 1, Math.floor(tap.x * width * scale));
      const y = Math.min(MASK_SIDE - 1, Math.floor(tap.y * height * scale));
      return values[y * MASK_SIDE + x] > 0 !== tap.keep;
    });
    return missed.length;
  });
  const least = Math.min(...wrong);
  return [1, 2, 0].find((index) => wrong[index] === least) ?? 0;
}
