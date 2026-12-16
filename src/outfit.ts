import { buttonPiece } from './match';
import type { ButtonState, Garment, Wearing } from './types';

export const INNER_TEE: Garment = {
  id: 'inner-tee',
  name: 'เสื้อยืดขาวด้านใน',
  kind: 'tee',
  color: '#f4f4f1',
  accent: '#f4f4f1',
  pattern: 'plain',
  fit: 'slim',
  sleeve: 'none',
  length: 'regular',
  buttons: false,
};

const BASE_SHORTS: Garment = {
  ...INNER_TEE,
  id: 'base-shorts',
  name: 'ขาสั้นซับใน',
  kind: 'shorts',
  length: 'short',
};

export interface Layers {
  inner?: Garment;
  upper?: Garment;
  upperButton: ButtonState;
  bottom?: Garment;
  outer?: Garment;
  outerButton: ButtonState;
  tucked: boolean;
}

/** How the pieces are worn together. The 2D and 3D figures share this so they always agree. */
export function layersOf(wearing: Wearing, button: ButtonState, tuck: boolean): Layers {
  const { dress, top } = wearing;
  const controlled = buttonPiece(wearing);
  const upper = dress ?? top;
  const bottom = dress ? undefined : wearing.bottom;
  // Styles know their own length; a plain jacket is drawn long enough to cover what is under it.
  const outer =
    wearing.outer && (wearing.outer.shape?.hem ? wearing.outer : { ...wearing.outer, length: 'long' as const });
  const upperButton = top && controlled === top ? button : 'relaxed';
  const outerButton = controlled === wearing.outer ? button : 'open';
  const bare = (!upper && outer) || (!dress && upper?.buttons && upperButton === 'open');
  return {
    inner: bare ? INNER_TEE : undefined,
    upper,
    upperButton,
    bottom,
    outer,
    outerButton,
    tucked: tuck && Boolean(bottom) && upperButton !== 'open',
  };
}

/** Plain underclothes where nothing has been chosen, because the 3D figure looks like a person. */
export function withBasics(layers: Layers): Layers {
  const bottom = layers.bottom ?? (layers.upper?.kind === 'dress' ? undefined : BASE_SHORTS);
  return { ...layers, bottom, inner: layers.inner ?? (layers.upper ? undefined : INNER_TEE) };
}
