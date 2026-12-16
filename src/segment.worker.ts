import * as ort from 'onnxruntime-web/wasm';
import glueUrl from 'onnxruntime-web/ort-wasm-simd-threaded.mjs?url';
import wasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';

/** Runs the segmentation model away from the page, which stays responsive while it thinks. */
export type Ask =
  | { id: number; type: 'open'; pixels: Float32Array; folder: string }
  | { id: number; type: 'cut'; points: Float32Array; labels: number[] };

export type Answer = { id: number; masks?: Float32Array; scores?: number[]; error?: string };

const SIDE = 1024;

// Browsers only share memory between threads when the site is served with the headers that public/sw.js adds.
ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(8, Math.ceil(navigator.hardwareConcurrency / 2)) : 1;
ort.env.wasm.initTimeout = 60_000;

const load = (folder: string, name: string) => ort.InferenceSession.create(`${folder}${name}.onnx`);
/** The threads start from a local copy of their script; some browsers refuse to let a worker fetch one itself. */
async function prepare(folder: string) {
  const glue = await (await fetch(glueUrl)).blob();
  const script = URL.createObjectURL(new Blob([glue], { type: 'text/javascript' }));
  ort.env.wasm.wasmPaths = { mjs: script, wasm: new URL(wasmUrl, self.location.href).href };
  return Promise.all([load(folder, 'vision_encoder_quantized'), load(folder, 'prompt_encoder_mask_decoder_quantized')]);
}

let models: Promise<[ort.InferenceSession, ort.InferenceSession]> | undefined;
let picture: ort.InferenceSession.ReturnType | undefined;

async function answer(ask: Ask): Promise<Answer> {
  if (ask.type === 'open') models ??= prepare(ask.folder);
  if (!models) throw new Error('No picture is open');
  const [encoder, decoder] = await models;
  if (ask.type === 'open') {
    picture = await encoder.run({ pixel_values: new ort.Tensor('float32', ask.pixels, [1, 3, SIDE, SIDE]) });
    return { id: ask.id };
  }
  if (!picture) throw new Error('No picture is open');
  const count = ask.labels.length;
  const result = await decoder.run({
    ...picture,
    input_points: new ort.Tensor('float32', ask.points, [1, 1, count, 2]),
    input_labels: new ort.Tensor('int64', BigInt64Array.from(ask.labels.map(BigInt)), [1, 1, count]),
  });
  return {
    id: ask.id,
    masks: result.pred_masks.data as Float32Array,
    scores: Array.from(result.iou_scores.data as Float32Array),
  };
}

// One at a time: a tap made while a picture is being read must wait for it.
let last: Promise<unknown> = Promise.resolve();
self.onmessage = ({ data }: MessageEvent<Ask>) => {
  last = last
    .then(() => answer(data))
    .catch((error: unknown): Answer => ({ id: data.id, error: String(error) }))
    .then((reply) => self.postMessage(reply));
};
