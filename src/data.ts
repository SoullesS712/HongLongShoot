import type { Grade } from './color';
import type {
  BodyShape,
  Figure,
  Fit,
  Garment,
  Kind,
  Length,
  Neck,
  LightId,
  Pattern,
  Profile,
  SceneId,
  Sleeve,
  Slot,
  Undertone,
} from './types';

export interface Light {
  id: LightId;
  name: string;
  hint: string;
  /** Applied to the scene. */
  scene: Grade;
  /** Applied to the figure; at night it stands under a lamp. */
  subject: Grade;
  sky: [string, string];
  /** Ground shadow: sideways lean, length and strength. */
  shadow: { lean: number; length: number; strength: number };
  /** Side the light comes from: -1 left, 0 above, 1 right. */
  from: -1 | 0 | 1;
  /** Strength of the light and dark sides on the figure. */
  modelling: number;
  glow: string;
}

export const LIGHTS: Light[] = [
  {
    id: 'morning',
    name: 'แสงเช้า',
    hint: 'นุ่ม อมเหลืองอ่อน',
    scene: { tint: [1.04, 1, 0.94], contrast: 0.92 },
    subject: { tint: [1.04, 1, 0.94], contrast: 0.95 },
    sky: ['#c4dbe6', '#f7dfc8'],
    shadow: { lean: 34, length: 8, strength: 0.2 },
    from: -1,
    modelling: 0.22,
    glow: '#ffe9c9',
  },
  {
    id: 'noon',
    name: 'แดดจัด',
    hint: 'คอนทราสต์สูง เงาแข็ง',
    scene: { tint: [1.1, 1.09, 1.04], contrast: 1.12 },
    subject: { tint: [1.12, 1.11, 1.07], contrast: 1.12 },
    sky: ['#4f9fd6', '#bfe0f0'],
    shadow: { lean: 4, length: 4, strength: 0.42 },
    from: 0,
    modelling: 0.3,
    glow: '#ffffff',
  },
  {
    id: 'cloudy',
    name: 'มีเมฆ',
    hint: 'เรียบ อมฟ้า แทบไม่มีเงา',
    scene: { tint: [0.93, 0.96, 1], contrast: 0.82 },
    subject: { tint: [0.95, 0.97, 1.01], contrast: 0.88 },
    sky: ['#b3bec6', '#d8dee1'],
    shadow: { lean: 0, length: 5, strength: 0.12 },
    from: 0,
    modelling: 0.08,
    glow: '#eef3f6',
  },
  {
    id: 'evening',
    name: 'แสงเย็น',
    hint: 'golden hour ทองอมส้ม',
    scene: { tint: [1.12, 0.92, 0.7], contrast: 0.98 },
    subject: { tint: [1.13, 0.96, 0.77], contrast: 1 },
    sky: ['#e89a66', '#fbd79c'],
    shadow: { lean: -58, length: 9, strength: 0.28 },
    from: 1,
    modelling: 0.34,
    glow: '#ffc477',
  },
  {
    id: 'night',
    name: 'กลางคืน',
    hint: 'มืด มีไฟส้มจากโคม',
    scene: { tint: [0.34, 0.42, 0.68], contrast: 0.9 },
    subject: { tint: [0.8, 0.7, 0.64], contrast: 1.02 },
    sky: ['#101a33', '#2d3c5f'],
    shadow: { lean: 20, length: 6, strength: 0.35 },
    from: -1,
    modelling: 0.4,
    glow: '#ffbf73',
  },
];

export interface Scene {
  id: SceneId;
  name: string;
  /** Colours right behind the figure, used for the score. */
  behind: string[];
}

export const SCENES: Scene[] = [
  { id: 'studio', name: 'ห้องลอง', behind: ['#d9dbdc'] },
  { id: 'forest', name: 'ในป่า', behind: ['#4c6b48', '#7c9566'] },
  { id: 'street', name: 'สตรีท', behind: ['#8f9496', '#b4aca2'] },
  { id: 'cafe', name: 'คาเฟ่', behind: ['#e6dccb', '#8c6244'] },
  { id: 'sea', name: 'ทะเล', behind: ['#5fa7b8', '#e6d5b1'] },
  { id: 'mountain', name: 'ภูเขา', behind: ['#7d93a8', '#8a9c6c'] },
];

export const SKINS: { hex: string; name: string }[] = [
  { hex: '#f6dfd0', name: 'ขาวมาก' },
  { hex: '#f0d0b8', name: 'ขาว' },
  { hex: '#e6bf9d', name: 'ขาวเหลือง' },
  { hex: '#d6a67f', name: 'น้ำผึ้ง' },
  { hex: '#bd8860', name: 'สองสี' },
  { hex: '#9c6a47', name: 'แทน' },
  { hex: '#744a31', name: 'เข้ม' },
  { hex: '#4b2f22', name: 'เข้มมาก' },
];

export const UNDERTONES: { id: Undertone; name: string; hint: string }[] = [
  { id: 'warm', name: 'อุ่น', hint: 'เส้นเลือดข้อมือออกเขียว ใส่ทองขึ้น' },
  { id: 'neutral', name: 'กลาง', hint: 'ดูไม่ออกว่าเขียวหรือฟ้า ใส่ได้ทั้งทองและเงิน' },
  { id: 'cool', name: 'เย็น', hint: 'เส้นเลือดข้อมือออกฟ้าม่วง ใส่เงินขึ้น' },
];

export const FIGURES: { id: Figure; name: string }[] = [
  { id: 'f', name: 'หญิง' },
  { id: 'm', name: 'ชาย' },
];

export const SHAPES: { id: BodyShape; name: string }[] = [
  { id: 'balanced', name: 'สมส่วน' },
  { id: 'straight', name: 'ทรงตรง' },
  { id: 'shoulder', name: 'ช่วงไหล่เด่น' },
  { id: 'hip', name: 'ช่วงสะโพกเด่น' },
  { id: 'middle', name: 'ช่วงกลางเต็ม' },
];

export const DEFAULT_PROFILE: Profile = {
  figure: 'f',
  height: 162,
  weight: 54,
  shape: 'balanced',
  custom: {},
  skin: '#d6a67f',
  undertone: 'warm',
};

export const KINDS: { id: Kind; name: string; slot: Slot }[] = [
  { id: 'tee', name: 'เสื้อยืด', slot: 'top' },
  { id: 'shirt', name: 'เสื้อเชิ้ต', slot: 'top' },
  { id: 'knit', name: 'เสื้อไหมพรม', slot: 'top' },
  { id: 'tank', name: 'เสื้อแขนกุด', slot: 'top' },
  { id: 'outer', name: 'เสื้อคลุม', slot: 'outer' },
  { id: 'trousers', name: 'กางเกงขายาว', slot: 'bottom' },
  { id: 'shorts', name: 'กางเกงขาสั้น', slot: 'bottom' },
  { id: 'skirt', name: 'กระโปรง', slot: 'bottom' },
  { id: 'dress', name: 'ชุดเดรส', slot: 'dress' },
];

export const slotOf = (garment: Pick<Garment, 'kind'>): Slot =>
  KINDS.find((kind) => kind.id === garment.kind)?.slot ?? 'top';

export const SLOT_NAMES: Record<Slot, string> = { top: 'ท่อนบน', bottom: 'ท่อนล่าง', outer: 'เสื้อคลุม', dress: 'ชุดเดรส' };
export const FIT_NAMES: Record<Fit, string> = { slim: 'เข้ารูป', regular: 'พอดี', loose: 'หลวม' };
export const LENGTH_NAMES: Record<Length, string> = { short: 'สั้น', regular: 'กลาง', long: 'ยาว' };
export const NECK_NAMES: Record<Neck | 'usual', string> = {
  usual: 'ปกติ',
  round: 'คอกลม',
  vee: 'คอวี',
  scoop: 'คอกว้าง',
  square: 'คอเหลี่ยม',
  boat: 'คอปาด',
  halter: 'คล้องคอ',
  straps: 'สายเดี่ยว',
  bare: 'เปิดไหล่ เกาะอก',
  collar: 'ปกเชิ้ต',
  lapel: 'ปกสูท',
  high: 'คอตั้ง คอเต่า',
  hood: 'มีฮู้ด',
};
export const PATTERN_NAMES: Record<Pattern, string> = {
  plain: 'สีพื้น',
  stripe: 'ลายทางตั้ง',
  breton: 'ลายขวาง',
  check: 'ลายสก็อต',
  dot: 'ลายจุด',
  denim: 'ผ้ายีนส์',
};
export const SLEEVE_NAMES: Record<Sleeve, string> = { none: 'ไม่มีแขน', short: 'แขนสั้น', long: 'แขนยาว' };

const garment = (
  id: string,
  name: string,
  kind: Kind,
  color: string,
  sample: Figure[],
  extra: Partial<Garment> = {},
): Garment => ({
  id,
  name,
  kind,
  color,
  accent: '#f6f6f3',
  pattern: 'plain',
  fit: 'regular',
  sleeve: 'short',
  length: 'regular',
  buttons: false,
  sample,
  ...extra,
});

const BOTH: Figure[] = ['f', 'm'];

export const SAMPLES: Garment[] = [
  garment('s-shirt-white', 'เชิ้ตขาว', 'shirt', '#f4f4f0', BOTH, { sleeve: 'long', buttons: true }),
  garment('s-shirt-stripe', 'เชิ้ตลายทางฟ้า', 'shirt', '#f1f4f6', BOTH, {
    sleeve: 'long',
    buttons: true,
    fit: 'loose',
    pattern: 'stripe',
    accent: '#7fa3c4',
  }),
  garment('s-tee-navy', 'เสื้อยืดกรมท่า', 'tee', '#26334d', BOTH),
  garment('s-knit-rust', 'ไหมพรมแดงอิฐ', 'knit', '#a94f34', ['f'], { sleeve: 'long', length: 'short' }),
  garment('s-tank-cream', 'แขนกุดครีม', 'tank', '#ede2cc', ['f'], { sleeve: 'none', fit: 'slim' }),
  garment('s-knit-sage', 'ไหมพรมเขียวเสจ', 'knit', '#9aaa8b', ['m'], { sleeve: 'long' }),
  garment('s-shirt-olive', 'เชิ้ตแขนสั้นมะกอก', 'shirt', '#6b7046', ['m'], { buttons: true, fit: 'loose' }),
  garment('s-jeans', 'ยีนส์ขาตรง', 'trousers', '#4c6b8e', BOTH, { pattern: 'denim', accent: '#6d8aaa' }),
  garment('s-trousers-beige', 'กางเกงขากว้างเบจ', 'trousers', '#cbb797', ['f'], { fit: 'loose' }),
  garment('s-chinos', 'กางเกงชิโน่เบจ', 'trousers', '#c2a981', ['m'], { fit: 'slim' }),
  garment('s-trousers-black', 'กางเกงดำ', 'trousers', '#232427', ['m']),
  garment('s-skirt-black', 'กระโปรงพลีทดำ', 'skirt', '#26272b', ['f'], { fit: 'loose' }),
  garment('s-skirt-cream', 'กระโปรงสั้นครีม', 'skirt', '#e9dcc2', ['f'], { length: 'short' }),
  garment('s-shorts-navy', 'ขาสั้นกรมท่า', 'shorts', '#2d3b57', ['m']),
  garment('s-dress-terracotta', 'เดรสส้มอิฐ', 'dress', '#c0653f', ['f'], { sleeve: 'none' }),
  garment('s-outer-oat', 'เบลเซอร์สีโอ๊ต', 'outer', '#d3c4a8', ['f'], { sleeve: 'long', buttons: true }),
  garment('s-outer-charcoal', 'แจ็กเกตเทาเข้ม', 'outer', '#4a4e53', ['m'], { sleeve: 'long', buttons: true }),
];
