import type { Body } from '../body';
import type { Layers } from '../outfit';
import type { Garment } from '../types';
import type { Surfaces } from './hang';
import type { Order } from './hang.worker';

/*
 * Orders draped clothes from the worker and keeps the latest ones. How cloth hangs does not depend on its colour, so
 * trying another colour costs nothing.
 */

const MOST = 10;
const known = new Map<string, Surfaces[]>();

const cutOf = (garment?: Garment) => {
  if (!garment) return undefined;
  const { kind, fit, length, sleeve, buttons, neck, shape, pattern } = garment;
  return [kind, fit, length, sleeve, buttons, neck, shape, pattern === 'denim'];
};

const keyOf = ({ body, layers }: Order) => {
  const { inner, upper, bottom, outer } = layers;
  return JSON.stringify([
    body,
    { ...layers, inner: cutOf(inner), upper: cutOf(upper), bottom: cutOf(bottom), outer: cutOf(outer) },
  ]);
};

interface Job {
  order: Order;
  done: (hung?: Surfaces[]) => void;
}

let worker: Worker | undefined;
let busy: Job | undefined;
let next: Job | undefined;

function start(): Worker {
  const started = new Worker(new URL('./hang.worker.ts', import.meta.url), { type: 'module' });
  const finish = (hung?: Surfaces[]) => {
    const job = busy;
    busy = undefined;
    run();
    job?.done(hung);
  };
  started.onmessage = ({ data }: MessageEvent<Surfaces[] | undefined>) => finish(data);
  started.onerror = () => {
    worker = undefined;
    finish();
  };
  return started;
}

function run() {
  if (busy || !next) return;
  busy = next;
  next = undefined;
  worker ??= start();
  worker.postMessage(busy.order);
}

/** The outfit as it hangs, if that has been worked out before. */
export function recall(body: Body, layers: Layers): Surfaces[] | undefined {
  const key = keyOf({ body, layers });
  const found = known.get(key);
  if (found) {
    known.delete(key);
    known.set(key, found);
  }
  return found;
}

/** Drapes an outfit. Nothing comes back when a newer one was ordered before this one's turn. */
export function hang(body: Body, layers: Layers): Promise<Surfaces[] | undefined> {
  const order = { body, layers };
  return new Promise((done) => {
    next?.done();
    next = {
      order,
      done: (hung) => {
        if (hung) {
          known.set(keyOf(order), hung);
          if (known.size > MOST) known.delete(known.keys().next().value as string);
        }
        done(hung);
      },
    };
    run();
  });
}
