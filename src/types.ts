export type Figure = 'f' | 'm';
export type BodyShape = 'balanced' | 'straight' | 'shoulder' | 'hip' | 'middle';
export type Undertone = 'warm' | 'neutral' | 'cool';

export interface Measurements {
  bust: number;
  waist: number;
  hip: number;
}

export interface Profile {
  figure: Figure;
  height: number;
  weight: number;
  shape: BodyShape;
  /** Only the values the user typed; the rest are estimated. */
  custom: Partial<Measurements>;
  skin: string;
  undertone: Undertone;
}

export type Kind = 'tee' | 'tank' | 'shirt' | 'knit' | 'outer' | 'trousers' | 'shorts' | 'skirt' | 'dress';
export type Slot = 'top' | 'bottom' | 'outer' | 'dress';
export type Fit = 'slim' | 'regular' | 'loose';
export type Sleeve = 'none' | 'short' | 'long';
/** Necklines that differ from what is usual for the kind: zipped up high, or off the shoulders. */
export type Neck = 'high' | 'bare';
export type Length = 'short' | 'regular' | 'long';
export type Pattern = 'plain' | 'stripe' | 'check' | 'denim';

export interface GarmentPhoto {
  src: string;
  /** Left and right edges of the garment's trunk, as 0..1 of the picture width. */
  left: number;
  right: number;
}

export interface Garment {
  id: string;
  name: string;
  kind: Kind;
  color: string;
  accent: string;
  pattern: Pattern;
  fit: Fit;
  sleeve: Sleeve;
  length: Length;
  buttons: boolean;
  neck?: Neck;
  photo?: GarmentPhoto;
  /** Draw the figure's garment in its main colour even though there is a photo. */
  flat?: boolean;
  /** Set on built-in examples: the figures they are shown for. */
  sample?: Figure[];
}

export type ButtonState = 'closed' | 'relaxed' | 'open';

export interface Look {
  topId?: string;
  bottomId?: string;
  outerId?: string;
  dressId?: string;
  button: ButtonState;
  tuck: boolean;
  /** Tries another colour on the main piece without changing the wardrobe. */
  tint?: string;
}

export interface PinnedLook extends Look {
  id: string;
}

export type LightId = 'morning' | 'noon' | 'cloudy' | 'evening' | 'night';
export type SceneId = 'studio' | 'forest' | 'street' | 'cafe' | 'sea' | 'mountain';

export interface Wearing {
  top?: Garment;
  bottom?: Garment;
  outer?: Garment;
  dress?: Garment;
}
