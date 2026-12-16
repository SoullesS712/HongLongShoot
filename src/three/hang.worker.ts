import type { Body } from '../body';
import type { Layers } from '../outfit';
import { assemble } from './assemble';
import { hangAll, type Surfaces } from './hang';

export interface Order {
  body: Body;
  layers: Layers;
}

/** Draping takes up to a few seconds on a phone, so it happens beside the page. Left empty when it failed. */
self.onmessage = ({ data: { body, layers } }: MessageEvent<Order>) => {
  let hung: Surfaces[] | undefined;
  try {
    hung = hangAll(body, assemble(body, layers));
  } catch (error) {
    console.error(error);
  }
  self.postMessage(hung);
};
