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
/** Necklines that differ from what is usual for the kind. */
export type Neck =
  'round' | 'vee' | 'scoop' | 'square' | 'boat' | 'halter' | 'straps' | 'bare' | 'collar' | 'lapel' | 'high' | 'hood';
export type Length = 'short' | 'regular' | 'long';
export type Pattern = 'plain' | 'stripe' | 'breton' | 'check' | 'dot' | 'denim';

/** A value that changes along a garment: [share of the way down, value]. */
export type Track = [share: number, value: number][];

export type Detail =
  | 'rib'
  | 'belt'
  | 'zip'
  | 'biker'
  | 'double'
  | 'satin'
  | 'quilt'
  | 'cargo'
  | 'patch'
  | 'cuff'
  | 'wrap'
  | 'slit'
  | 'placket';

/** What sets a style apart from the plain garment of its kind. Everything left out keeps the usual shape. */
export interface Shape {
  /** Lower edge, as a share of the height measured from the top of the head. */
  hem?: number;
  /** Extra room all around, in cm. */
  ease?: number;
  /** 0 hangs straight from the chest, 1 follows the waist. */
  waist?: number;
  /** Where the fitted part of a dress ends: 0 at the waist, 1 at the bust, below 0 towards the hips. */
  raise?: number;
  /** Extra half width at the hem of a top, in cm. */
  flare?: number;
  /** Half width of a skirt from the hips to the hem, against the hips. */
  skirt?: Track;
  /** Room in a trouser leg from the crotch to the hem, in cm. */
  leg?: Track;
  /** How far down the arm the sleeve reaches: 1 is the wrist. */
  sleeve?: number;
  /** Room in a sleeve from the shoulder to its end, in cm. */
  arm?: Track;
  /** Number and depth of the pleats. */
  folds?: [count: number, depth: number];
  /** Layers of ruffles. */
  tiers?: number;
  /** Height of a collar that stands up, in cm. */
  stand?: number;
  details?: Detail[];
  /** Smooth cloth reflects more. */
  shine?: 'leather' | 'satin';
}

/** Edges of the garment in its photo, as shares of the photo's width. */
export interface PhotoOutline {
  /** Height of the photo against its width. */
  aspect: number;
  /** From top to bottom: left edge, gap between the legs from and to, right edge. */
  rows: [number, number, number, number][];
  /** Length of the sleeves against the width of the trunk. */
  sleeve: number;
}

export interface GarmentPhoto {
  src: string;
  /** Left and right edges of the garment's trunk, as 0..1 of the picture width. */
  left: number;
  right: number;
  outline?: PhotoOutline;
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
  shape?: Shape;
  /** The style in the catalogue this garment was made from. */
  style?: string;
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
