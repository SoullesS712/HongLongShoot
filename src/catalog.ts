import { slotOf } from './data';
import type { Detail, Figure, Garment, Kind, Pattern, Shape } from './types';

/*
 * Garment styles people wear around the world, each described by how it differs from the plain garment of its kind.
 * The names follow the usual retail terms; the measurements are typical cuts, not the sizes of any brand.
 */

export type GroupId =
  | 'tee'
  | 'shirt'
  | 'knit'
  | 'outer'
  | 'trousers'
  | 'jeans'
  | 'shorts'
  | 'skirt-short'
  | 'skirt-long'
  | 'dress'
  | 'suit';

export const GROUPS: { id: GroupId; name: string }[] = [
  { id: 'tee', name: 'เสื้อยืด เสื้อกล้าม' },
  { id: 'shirt', name: 'เชิ้ต เบลาส์' },
  { id: 'knit', name: 'ไหมพรม สเวต' },
  { id: 'outer', name: 'เสื้อนอก' },
  { id: 'trousers', name: 'กางเกงขายาว' },
  { id: 'jeans', name: 'ยีนส์' },
  { id: 'shorts', name: 'กางเกงขาสั้น' },
  { id: 'skirt-short', name: 'กระโปรงสั้น' },
  { id: 'skirt-long', name: 'กระโปรงยาว' },
  { id: 'dress', name: 'เดรส' },
  { id: 'suit', name: 'สูท ชุดเข้าเซ็ต' },
];

/** One garment of a style, without its colour. */
export interface Part {
  name: string;
  kind: Kind;
  cut: Partial<Pick<Garment, 'fit' | 'sleeve' | 'length' | 'buttons' | 'neck' | 'shape'>>;
  pattern?: Pattern;
  accent?: string;
}

export interface Style {
  id: string;
  group: GroupId;
  name: string;
  /** Figures it is usually made for. Anyone can still pick it. */
  who: Figure[];
  color: string;
  /** A suit has two. The first one gives the style its picture. */
  parts: Part[];
}

type Cut = Part['cut'];
const BOTH: Figure[] = ['f', 'm'];
const HER: Figure[] = ['f'];
const HIM: Figure[] = ['m'];

const DENIM = { pattern: 'denim', accent: '#7d98b5' } as const;
const LONG: Cut = { sleeve: 'long' };
const BARE_ARMS: Cut = { sleeve: 'none' };
const FRONT: Cut = { sleeve: 'long', buttons: true };
const shape = (value: Shape, ...details: Detail[]): { shape: Shape } => ({
  shape: details.length > 0 ? { ...value, details } : value,
});

function one(
  group: GroupId,
  id: string,
  name: string,
  who: Figure[],
  kind: Kind,
  color: string,
  cut: Cut = {},
  look: Pick<Part, 'pattern' | 'accent'> = {},
): Style {
  return { id, group, name, who, color, parts: [{ name, kind, cut, ...look }] };
}

const tees: Style[] = [
  one('tee', 'tee-crew', 'เสื้อยืดคอกลม', BOTH, 'tee', '#f2f1ec', { neck: 'round' }),
  one('tee', 'tee-vee', 'เสื้อยืดคอวี', BOTH, 'tee', '#3b4048', { neck: 'vee' }),
  one('tee', 'tee-oversize', 'เสื้อยืดโอเวอร์ไซซ์', BOTH, 'tee', '#c9c2b4', {
    neck: 'round',
    fit: 'loose',
    ...shape({ hem: 0.545, sleeve: 0.46, ease: 1.5 }),
  }),
  one('tee', 'tee-long', 'เสื้อยืดแขนยาว', BOTH, 'tee', '#6d7f8c', { neck: 'round', ...LONG }),
  one(
    'tee',
    'tee-breton',
    'เสื้อยืดลายขวาง',
    BOTH,
    'tee',
    '#f1efe8',
    { neck: 'boat', sleeve: 'long' },
    {
      pattern: 'breton',
      accent: '#26334d',
    },
  ),
  one('tee', 'tee-crop', 'เสื้อยืดครอป', HER, 'tee', '#e7b9bd', { neck: 'round', fit: 'slim', ...shape({ hem: 0.385 }) }),
  one('tee', 'tee-henley', 'เสื้อเฮนลีย์', HIM, 'tee', '#8b8a78', {
    neck: 'round',
    ...LONG,
    ...shape({}, 'placket'),
  }),
  one('tee', 'tee-polo', 'เสื้อโปโล', BOTH, 'tee', '#2f5d50', { neck: 'collar', ...shape({}, 'placket') }),
  one('tee', 'tank-classic', 'เสื้อกล้าม', BOTH, 'tank', '#f4f4f1', { neck: 'scoop', ...BARE_ARMS, fit: 'slim' }),
  one('tee', 'tank-muscle', 'เสื้อแขนกุดคอกลม', BOTH, 'tank', '#4b4f54', { neck: 'round', ...BARE_ARMS }),
  one('tee', 'cami', 'เสื้อสายเดี่ยว', HER, 'tank', '#d9c7ae', {
    neck: 'straps',
    ...BARE_ARMS,
    ...shape({ shine: 'satin' }),
  }),
  one('tee', 'tube', 'เสื้อเกาะอก', HER, 'tank', '#23252a', {
    neck: 'bare',
    ...BARE_ARMS,
    fit: 'slim',
    ...shape({ hem: 0.4 }),
  }),
  one('tee', 'halter', 'เสื้อคล้องคอ', HER, 'tank', '#b5533c', {
    neck: 'halter',
    ...BARE_ARMS,
    fit: 'slim',
    ...shape({ hem: 0.42 }),
  }),
];

const shirts: Style[] = [
  one('shirt', 'shirt-dress', 'เชิ้ตทำงาน', BOTH, 'shirt', '#f4f4f0', { ...FRONT, fit: 'slim' }),
  one('shirt', 'shirt-oxford', 'เชิ้ตอ็อกซ์ฟอร์ด', BOTH, 'shirt', '#b4cbe0', { ...FRONT, ...shape({}, 'patch') }),
  one('shirt', 'shirt-short', 'เชิ้ตแขนสั้น', BOTH, 'shirt', '#d8dccf', { buttons: true }),
  one('shirt', 'shirt-camp', 'เชิ้ตฮาวาย', BOTH, 'shirt', '#2f7f86', {
    neck: 'lapel',
    buttons: true,
    fit: 'loose',
    ...shape({ sleeve: 0.42 }),
  }),
  one(
    'shirt',
    'shirt-flannel',
    'เชิ้ตลายสก็อต',
    BOTH,
    'shirt',
    '#8c2f2c',
    { ...FRONT, fit: 'loose' },
    {
      pattern: 'check',
      accent: '#23252a',
    },
  ),
  one('shirt', 'shirt-denim', 'เชิ้ตยีนส์', BOTH, 'shirt', '#5c7fa3', { ...FRONT, ...shape({}, 'patch') }, DENIM),
  one('shirt', 'shirt-band', 'เชิ้ตคอจีน', BOTH, 'shirt', '#e9e2d2', { ...FRONT, neck: 'high', ...shape({ stand: 2.6 }) }),
  one('shirt', 'shirt-long', 'เชิ้ตตัวยาว', HER, 'shirt', '#f1f0ea', { ...FRONT, fit: 'loose', ...shape({ hem: 0.63 }) }),
  one('shirt', 'blouse-puff', 'เบลาส์แขนพอง', HER, 'shirt', '#f3dfe0', {
    neck: 'square',
    sleeve: 'short',
    ...shape({
      sleeve: 0.4,
      arm: [
        [0, 1.6],
        [0.45, 4.6],
        [0.85, 3.6],
        [1, 0.6],
      ],
    }),
  }),
  one('shirt', 'blouse-bishop', 'เบลาส์แขนบิชอป', HER, 'shirt', '#ece6da', {
    neck: 'high',
    sleeve: 'long',
    ...shape({
      stand: 3,
      arm: [
        [0, 0.6],
        [0.4, 1.8],
        [0.85, 5],
        [1, 0.3],
      ],
    }),
  }),
  one('shirt', 'blouse-bell', 'เบลาส์แขนกระดิ่ง', HER, 'shirt', '#7fa99b', {
    neck: 'vee',
    sleeve: 'long',
    ...shape({
      sleeve: 0.86,
      arm: [
        [0, 0.2],
        [0.5, 0.6],
        [0.75, 2.4],
        [1, 5.4],
      ],
    }),
  }),
  one('shirt', 'blouse-wrap', 'เบลาส์พันหน้า', HER, 'shirt', '#a8455a', {
    neck: 'vee',
    sleeve: 'long',
    fit: 'slim',
    ...shape({ sleeve: 0.72 }, 'wrap'),
  }),
  one('shirt', 'blouse-peplum', 'เสื้อเอวระบาย', HER, 'shirt', '#34425e', {
    neck: 'round',
    sleeve: 'short',
    fit: 'slim',
    ...shape({ waist: 1, flare: 6.5, hem: 0.505, folds: [10, 0.05] }),
  }),
  one('shirt', 'blouse-off', 'เสื้อเปิดไหล่', HER, 'tee', '#f0e6d4', {
    neck: 'bare',
    sleeve: 'short',
    ...shape({
      hem: 0.44,
      sleeve: 0.42,
      arm: [
        [0, 1],
        [0.6, 2.6],
        [1, 1.4],
      ],
    }),
  }),
];

const knits: Style[] = [
  one('knit', 'knit-crew', 'ไหมพรมคอกลม', BOTH, 'knit', '#b08a5b', { ...LONG, ...shape({}, 'rib') }),
  one('knit', 'knit-vee', 'ไหมพรมคอวี', BOTH, 'knit', '#39465f', { ...LONG, neck: 'vee', ...shape({}, 'rib') }),
  one('knit', 'knit-turtle', 'เสื้อคอเต่า', BOTH, 'knit', '#23252a', { ...LONG, neck: 'high', fit: 'slim' }),
  one('knit', 'knit-chunky', 'ไหมพรมตัวหนา', BOTH, 'knit', '#e5dcc8', {
    ...LONG,
    neck: 'high',
    fit: 'loose',
    ...shape({ ease: 1.5, stand: 6.5 }, 'rib'),
  }),
  one('knit', 'knit-vest', 'เสื้อกั๊กไหมพรม', BOTH, 'knit', '#6f7a52', { ...BARE_ARMS, neck: 'vee', ...shape({}, 'rib') }),
  one('knit', 'sweatshirt', 'สเวตเชิ้ต', BOTH, 'tee', '#a9adb0', {
    ...LONG,
    neck: 'round',
    fit: 'loose',
    ...shape({ hem: 0.515 }, 'rib'),
  }),
  one('knit', 'hoodie', 'ฮู้ดสวมหัว', BOTH, 'tee', '#56604f', {
    ...LONG,
    neck: 'hood',
    fit: 'loose',
    ...shape({ hem: 0.52 }, 'rib'),
  }),
];

const outers: Style[] = [
  one('outer', 'cardigan', 'คาร์ดิแกน', BOTH, 'outer', '#c8b89c', {
    ...FRONT,
    neck: 'vee',
    ...shape({ hem: 0.52 }, 'rib'),
  }),
  one('outer', 'cardigan-long', 'คาร์ดิแกนยาว', HER, 'outer', '#9c8f86', {
    ...FRONT,
    neck: 'vee',
    fit: 'loose',
    ...shape({ hem: 0.7 }),
  }),
  one('outer', 'hoodie-zip', 'ฮู้ดซิปหน้า', BOTH, 'outer', '#4f5b46', {
    ...FRONT,
    neck: 'hood',
    ...shape({ hem: 0.52 }, 'zip', 'rib'),
  }),
  one('outer', 'blazer', 'เบลเซอร์', BOTH, 'outer', '#2b3346', { ...FRONT, ...shape({ hem: 0.545 }) }),
  one('outer', 'blazer-double', 'เบลเซอร์กระดุมสองแถว', BOTH, 'outer', '#d0c1a5', {
    ...FRONT,
    ...shape({ hem: 0.555, ease: 0.8 }, 'double'),
  }),
  one('outer', 'blazer-crop', 'เบลเซอร์ครอป', HER, 'outer', '#e4d7d2', { ...FRONT, ...shape({ hem: 0.43 }) }),
  one('outer', 'bomber', 'แจ็กเกตบอมเบอร์', BOTH, 'outer', '#4b5238', {
    ...FRONT,
    neck: 'high',
    ...shape({ hem: 0.485, stand: 3, ease: 1.2 }, 'zip', 'rib'),
  }),
  one(
    'outer',
    'denim-jacket',
    'แจ็กเกตยีนส์',
    BOTH,
    'outer',
    '#4f7195',
    {
      ...FRONT,
      neck: 'collar',
      ...shape({ hem: 0.475 }, 'patch'),
    },
    DENIM,
  ),
  one('outer', 'biker', 'แจ็กเกตหนังไบเกอร์', BOTH, 'outer', '#1f2023', {
    ...FRONT,
    fit: 'slim',
    ...shape({ hem: 0.465, shine: 'leather' }, 'biker'),
  }),
  one('outer', 'overshirt', 'แจ็กเกตทรงเชิ้ต', BOTH, 'outer', '#7a6448', {
    ...FRONT,
    neck: 'collar',
    ...shape({ hem: 0.54 }, 'patch'),
  }),
  one('outer', 'windbreaker', 'แจ็กเกตกันลม', BOTH, 'outer', '#3f6f9c', {
    ...FRONT,
    neck: 'hood',
    ...shape({ hem: 0.525, ease: 1 }, 'zip'),
  }),
  one('outer', 'puffer', 'แจ็กเกตพัฟเฟอร์', BOTH, 'outer', '#33363b', {
    ...FRONT,
    neck: 'high',
    ...shape({ hem: 0.51, ease: 2.2, stand: 5.5 }, 'zip', 'quilt'),
  }),
  one('outer', 'puffer-vest', 'เสื้อกั๊กพัฟเฟอร์', BOTH, 'outer', '#8c3b2e', {
    ...BARE_ARMS,
    buttons: true,
    neck: 'high',
    ...shape({ hem: 0.5, ease: 1.4, stand: 5 }, 'zip', 'quilt'),
  }),
  one('outer', 'parka', 'เสื้อพาร์กา', BOTH, 'outer', '#5d6345', {
    ...FRONT,
    neck: 'hood',
    fit: 'loose',
    ...shape({ hem: 0.64 }, 'zip', 'patch'),
  }),
  one('outer', 'trench', 'เทรนช์โค้ต', BOTH, 'outer', '#c2a67c', {
    ...FRONT,
    ...shape({ hem: 0.76, waist: 0.8, flare: 4 }, 'double', 'belt'),
  }),
  one('outer', 'overcoat', 'โอเวอร์โค้ต', BOTH, 'outer', '#6b6560', { ...FRONT, ...shape({ hem: 0.75, ease: 1.2 }) }),
  one('outer', 'wrap-coat', 'โค้ตผูกเอว', HER, 'outer', '#b48d66', {
    ...FRONT,
    fit: 'loose',
    ...shape({ hem: 0.78, waist: 0.9, flare: 3 }, 'belt'),
  }),
  one('outer', 'waistcoat', 'เสื้อกั๊กสูท', BOTH, 'outer', '#474b52', {
    ...BARE_ARMS,
    buttons: true,
    neck: 'vee',
    fit: 'slim',
    ...shape({ hem: 0.465 }),
  }),
];

const trousers: Style[] = [
  one('trousers', 'tr-dress', 'สแล็ก', BOTH, 'trousers', '#34373c', {}),
  one('trousers', 'tr-chino', 'ชิโน่', BOTH, 'trousers', '#c2a981', { fit: 'slim' }),
  one('trousers', 'tr-cigarette', 'ขาเดฟห้าส่วน', HER, 'trousers', '#23252a', {
    ...shape({
      hem: 0.885,
      leg: [
        [0, 0.8],
        [0.6, 0.9],
        [1, 1],
      ],
    }),
  }),
  one('trousers', 'tr-tapered', 'ขาสอบ', BOTH, 'trousers', '#5b5f58', {
    ...shape({
      hem: 0.935,
      leg: [
        [0, 2.4],
        [0.4, 2.8],
        [1, 1.6],
      ],
    }),
  }),
  one('trousers', 'tr-wide', 'ขากว้าง', BOTH, 'trousers', '#cbb797', {
    ...shape({
      hem: 0.968,
      leg: [
        [0, 2.4],
        [0.5, 5],
        [1, 7.6],
      ],
    }),
  }),
  one('trousers', 'tr-palazzo', 'ปาลาซโซ่', HER, 'trousers', '#3f5d62', {
    ...shape({
      hem: 0.97,
      leg: [
        [0, 2.6],
        [0.5, 7],
        [1, 12.5],
      ],
    }),
  }),
  one('trousers', 'tr-flare', 'ขาม้า', HER, 'trousers', '#7a4a3c', {
    ...shape({
      hem: 0.972,
      leg: [
        [0, 0.6],
        [0.45, 0.8],
        [0.7, 2.8],
        [1, 8.2],
      ],
    }),
  }),
  one('trousers', 'tr-culotte', 'คูลอตต์', HER, 'trousers', '#a9b3a0', {
    ...shape({
      hem: 0.82,
      leg: [
        [0, 2.4],
        [0.5, 6],
        [1, 9.5],
      ],
    }),
  }),
  one('trousers', 'tr-jogger', 'จ็อกเกอร์', BOTH, 'trousers', '#8d9196', {
    ...shape(
      {
        hem: 0.935,
        leg: [
          [0, 2],
          [0.5, 3.2],
          [0.9, 3.4],
          [1, 0.6],
        ],
      },
      'rib',
    ),
  }),
  one('trousers', 'tr-cargo', 'คาร์โก้', BOTH, 'trousers', '#6a6b4c', {
    ...shape(
      {
        hem: 0.955,
        leg: [
          [0, 2.4],
          [0.5, 4.2],
          [1, 4.6],
        ],
      },
      'cargo',
    ),
  }),
  one('trousers', 'tr-leggings', 'เลกกิ้ง', HER, 'trousers', '#1f2023', {
    fit: 'slim',
    ...shape({
      hem: 0.925,
      leg: [
        [0, 0.9],
        [1, 1],
      ],
    }),
  }),
  one('trousers', 'tr-harem', 'กางเกงฮาเร็ม', BOTH, 'trousers', '#7c3f46', {
    ...shape({
      hem: 0.925,
      leg: [
        [0, 4],
        [0.45, 7.4],
        [0.85, 5],
        [1, 0.6],
      ],
    }),
  }),
  one('trousers', 'tr-leather', 'กางเกงหนัง', BOTH, 'trousers', '#242529', {
    fit: 'slim',
    ...shape({ shine: 'leather' }),
  }),
];

const jeans: Style[] = [
  one(
    'jeans',
    'je-skinny',
    'ยีนส์สกินนี่',
    BOTH,
    'trousers',
    '#2f4868',
    {
      fit: 'slim',
      ...shape({
        hem: 0.93,
        leg: [
          [0, 1.1],
          [1, 1.1],
        ],
      }),
    },
    DENIM,
  ),
  one('jeans', 'je-slim', 'ยีนส์สลิม', BOTH, 'trousers', '#3f5f85', { fit: 'slim' }, DENIM),
  one('jeans', 'je-straight', 'ยีนส์ขาตรง', BOTH, 'trousers', '#4c6b8e', {}, DENIM),
  one(
    'jeans',
    'je-mom',
    'ยีนส์เอวสูงขาสอบ',
    HER,
    'trousers',
    '#7f9dbb',
    {
      ...shape({
        hem: 0.92,
        leg: [
          [0, 2.4],
          [0.45, 3],
          [1, 2],
        ],
      }),
    },
    DENIM,
  ),
  one(
    'jeans',
    'je-boot',
    'ยีนส์บูตคัต',
    BOTH,
    'trousers',
    '#3a5578',
    {
      ...shape({
        hem: 0.968,
        leg: [
          [0, 1],
          [0.5, 1.2],
          [1, 4.2],
        ],
      }),
    },
    DENIM,
  ),
  one(
    'jeans',
    'je-flare',
    'ยีนส์ขาม้า',
    HER,
    'trousers',
    '#57779b',
    {
      ...shape({
        hem: 0.972,
        leg: [
          [0, 0.6],
          [0.45, 0.9],
          [0.7, 3],
          [1, 8.6],
        ],
      }),
    },
    DENIM,
  ),
  one(
    'jeans',
    'je-wide',
    'ยีนส์ขากว้าง',
    BOTH,
    'trousers',
    '#6d8cad',
    {
      ...shape({
        hem: 0.968,
        leg: [
          [0, 2.6],
          [0.5, 5.2],
          [1, 7.4],
        ],
      }),
    },
    DENIM,
  ),
  one(
    'jeans',
    'je-barrel',
    'ยีนส์ทรงถัง',
    HER,
    'trousers',
    '#86a1bc',
    {
      ...shape({
        hem: 0.925,
        leg: [
          [0, 3],
          [0.5, 7.2],
          [0.8, 5],
          [1, 2.4],
        ],
      }),
    },
    DENIM,
  ),
  one(
    'jeans',
    'je-baggy',
    'ยีนส์แบ็กกี้',
    BOTH,
    'trousers',
    '#33475f',
    {
      ...shape({
        hem: 0.968,
        leg: [
          [0, 4],
          [0.5, 5.6],
          [1, 5.6],
        ],
      }),
    },
    DENIM,
  ),
  one('jeans', 'je-cuffed', 'ยีนส์พับขา', BOTH, 'trousers', '#4a678a', { ...shape({ hem: 0.91 }, 'cuff') }, DENIM),
];

const shorts: Style[] = [
  one('shorts', 'sh-hot', 'ขาสั้นพิเศษ', HER, 'shorts', '#e8ddca', { fit: 'slim', ...shape({ hem: 0.565 }) }),
  one('shorts', 'sh-denim', 'ยีนส์ขาสั้น', BOTH, 'shorts', '#6b8bad', { ...shape({ hem: 0.6 }, 'cuff') }, DENIM),
  one(
    'shorts',
    'sh-jorts',
    'ยีนส์ขาสามส่วน',
    BOTH,
    'shorts',
    '#48678c',
    {
      ...shape({
        hem: 0.735,
        leg: [
          [0, 3],
          [1, 5.6],
        ],
      }),
    },
    DENIM,
  ),
  one('shorts', 'sh-chino', 'ชิโน่ขาสั้น', BOTH, 'shorts', '#c9b48e', { ...shape({ hem: 0.665 }) }),
  one('shorts', 'sh-bermuda', 'เบอร์มิวดา', BOTH, 'shorts', '#3d475a', { ...shape({ hem: 0.715 }) }),
  one('shorts', 'sh-cargo', 'คาร์โก้ขาสั้น', BOTH, 'shorts', '#767552', {
    fit: 'loose',
    ...shape({ hem: 0.715 }, 'cargo'),
  }),
  one('shorts', 'sh-sport', 'ขาสั้นกีฬา', BOTH, 'shorts', '#25282d', {
    fit: 'loose',
    ...shape({ hem: 0.625, shine: 'satin' }),
  }),
  one('shorts', 'sh-flared', 'ขาสั้นบาน', HER, 'shorts', '#b9787a', {
    ...shape({
      hem: 0.61,
      leg: [
        [0, 2],
        [1, 6],
      ],
    }),
  }),
];

const PENCIL: Shape['skirt'] = [
  [0, 1.03],
  [0.5, 0.98],
  [1, 0.86],
];
const A_LINE: Shape['skirt'] = [
  [0, 1.04],
  [1, 1.42],
];
const CIRCLE: Shape['skirt'] = [
  [0, 1.1],
  [0.4, 1.46],
  [1, 2.02],
];

const shortSkirts: Style[] = [
  one('skirt-short', 'sk-mini', 'มินิทรงตรง', HER, 'skirt', '#26272b', {
    fit: 'slim',
    ...shape({
      hem: 0.62,
      skirt: [
        [0, 1.05],
        [1, 1.09],
      ],
    }),
  }),
  one('skirt-short', 'sk-mini-a', 'มินิทรงเอ', HER, 'skirt', '#b98b52', {
    ...shape({ hem: 0.625, skirt: A_LINE, folds: [6, 0.02] }),
  }),
  one('skirt-short', 'sk-tennis', 'กระโปรงเทนนิส', HER, 'skirt', '#f2f2ee', {
    ...shape({
      hem: 0.61,
      skirt: [
        [0, 1.1],
        [1, 1.46],
      ],
      folds: [26, 0.045],
    }),
  }),
  one('skirt-short', 'sk-skater', 'กระโปรงสเกตเตอร์', HER, 'skirt', '#8b2f3a', {
    ...shape({
      hem: 0.64,
      skirt: [
        [0, 1.12],
        [1, 1.78],
      ],
      folds: [9, 0.06],
    }),
  }),
  one('skirt-short', 'sk-bubble', 'กระโปรงบอลลูน', HER, 'skirt', '#1f2023', {
    ...shape({
      hem: 0.625,
      skirt: [
        [0, 1.2],
        [0.5, 1.52],
        [0.8, 1.5],
        [1, 1.08],
      ],
      folds: [14, 0.05],
    }),
  }),
  one('skirt-short', 'sk-ruffle', 'มินิระบายชั้น', HER, 'skirt', '#e6c3c6', {
    ...shape({
      hem: 0.625,
      skirt: [
        [0, 1.06],
        [1, 1.4],
      ],
      folds: [13, 0.04],
      tiers: 3,
    }),
  }),
  one(
    'skirt-short',
    'sk-denim',
    'กระโปรงยีนส์',
    HER,
    'skirt',
    '#5b7da2',
    {
      ...shape({
        hem: 0.635,
        skirt: [
          [0, 1.05],
          [1, 1.16],
        ],
        folds: [0, 0],
      }),
    },
    DENIM,
  ),
  one('skirt-short', 'sk-leather', 'มินิหนัง', HER, 'skirt', '#2a2426', {
    fit: 'slim',
    ...shape(
      {
        hem: 0.625,
        skirt: [
          [0, 1.05],
          [1, 1.13],
        ],
        shine: 'leather',
      },
      'zip',
    ),
  }),
];

const longSkirts: Style[] = [
  one('skirt-long', 'sk-pencil', 'ทรงดินสอ', HER, 'skirt', '#3a3d44', {
    fit: 'slim',
    ...shape({ hem: 0.745, skirt: PENCIL }),
  }),
  one('skirt-long', 'sk-aline', 'ทรงเอยาวคลุมเข่า', HER, 'skirt', '#7c8a6c', {
    ...shape({ hem: 0.775, skirt: A_LINE, folds: [6, 0.03] }),
  }),
  one('skirt-long', 'sk-pleat', 'พลีทมิดิ', HER, 'skirt', '#c9b9a4', {
    ...shape({
      hem: 0.82,
      skirt: [
        [0, 1.08],
        [1, 1.5],
      ],
      folds: [30, 0.04],
    }),
  }),
  one('skirt-long', 'sk-circle', 'กระโปรงวงกลม', HER, 'skirt', '#2e4a5f', {
    ...shape({ hem: 0.79, skirt: CIRCLE, folds: [10, 0.07] }),
  }),
  one('skirt-long', 'sk-wrap', 'กระโปรงพัน', HER, 'skirt', '#a5563f', {
    ...shape({ hem: 0.8, skirt: A_LINE, folds: [5, 0.025] }, 'wrap'),
  }),
  one('skirt-long', 'sk-tulip', 'ทรงทิวลิป', HER, 'skirt', '#9a6f86', {
    ...shape({
      hem: 0.735,
      skirt: [
        [0, 1.2],
        [0.35, 1.24],
        [1, 1.02],
      ],
      folds: [8, 0.02],
    }),
  }),
  one('skirt-long', 'sk-satin', 'กระโปรงซาติน', HER, 'skirt', '#c7ad86', {
    ...shape({
      hem: 0.84,
      skirt: [
        [0, 1.04],
        [1, 1.28],
      ],
      folds: [5, 0.035],
      shine: 'satin',
    }),
  }),
  one('skirt-long', 'sk-slit', 'กระโปรงผ่าข้าง', HER, 'skirt', '#23252a', {
    ...shape(
      {
        hem: 0.85,
        skirt: [
          [0, 1.04],
          [1, 1.12],
        ],
        folds: [4, 0.02],
      },
      'slit',
    ),
  }),
  one('skirt-long', 'sk-mermaid', 'ทรงหางปลา', HER, 'skirt', '#4a3247', {
    ...shape({
      hem: 0.92,
      skirt: [
        [0, 1.03],
        [0.5, 0.86],
        [0.68, 0.9],
        [1, 1.75],
      ],
      folds: [9, 0.04],
    }),
  }),
  one('skirt-long', 'sk-tier', 'แม็กซี่ระบายชั้น', HER, 'skirt', '#eee5d3', {
    ...shape({
      hem: 0.935,
      skirt: [
        [0, 1.08],
        [1, 1.85],
      ],
      folds: [15, 0.04],
      tiers: 4,
    }),
  }),
  one('skirt-long', 'sk-maxi', 'แม็กซี่ทรงเอ', HER, 'skirt', '#6f86a3', {
    ...shape({
      hem: 0.945,
      skirt: [
        [0, 1.05],
        [1, 1.65],
      ],
      folds: [8, 0.045],
    }),
  }),
  one(
    'skirt-long',
    'sk-denim-long',
    'กระโปรงยีนส์ยาว',
    HER,
    'skirt',
    '#45648a',
    {
      ...shape({
        hem: 0.9,
        skirt: [
          [0, 1.05],
          [1, 1.14],
        ],
        folds: [0, 0],
      }),
    },
    DENIM,
  ),
];

const dresses: Style[] = [
  one('dress', 'dr-sheath', 'เดรสเข้ารูป', HER, 'dress', '#2c3347', {
    ...BARE_ARMS,
    neck: 'round',
    fit: 'slim',
    ...shape({ hem: 0.735, waist: 0.9, skirt: PENCIL, folds: [0, 0] }),
  }),
  one('dress', 'dr-shift', 'เดรสทรงตรง', HER, 'dress', '#d7c7a6', {
    ...BARE_ARMS,
    neck: 'boat',
    ...shape({
      hem: 0.68,
      waist: 0,
      skirt: [
        [0, 1.08],
        [1, 1.14],
      ],
      folds: [0, 0],
    }),
  }),
  one('dress', 'dr-aline', 'เดรสทรงเอ', HER, 'dress', '#5f8574', {
    neck: 'round',
    sleeve: 'short',
    ...shape({ hem: 0.72, waist: 0.75, skirt: A_LINE, folds: [7, 0.03] }),
  }),
  one('dress', 'dr-skater', 'เดรสเอวรัดกระโปรงบาน', HER, 'dress', '#a4313d', {
    ...BARE_ARMS,
    neck: 'scoop',
    fit: 'slim',
    ...shape({ hem: 0.69, waist: 1, skirt: CIRCLE, folds: [10, 0.06] }),
  }),
  one('dress', 'dr-empire', 'เดรสเอวสูงใต้อก', HER, 'dress', '#b7c4d6', {
    sleeve: 'short',
    neck: 'square',
    ...shape({
      hem: 0.8,
      raise: 0.62,
      skirt: [
        [0, 1.2],
        [1, 1.6],
      ],
      folds: [12, 0.035],
    }),
  }),
  one('dress', 'dr-slip', 'สลิปเดรส', HER, 'dress', '#cdb28a', {
    ...BARE_ARMS,
    neck: 'straps',
    fit: 'slim',
    ...shape({
      hem: 0.82,
      waist: 0.6,
      skirt: [
        [0, 1.04],
        [1, 1.22],
      ],
      folds: [5, 0.03],
      shine: 'satin',
    }),
  }),
  one('dress', 'dr-bodycon', 'บอดี้คอน', HER, 'dress', '#1f2023', {
    ...BARE_ARMS,
    neck: 'scoop',
    fit: 'slim',
    ...shape({
      hem: 0.63,
      waist: 1,
      skirt: [
        [0, 1.02],
        [1, 0.96],
      ],
      folds: [0, 0],
    }),
  }),
  one('dress', 'dr-wrap', 'แรปเดรส', HER, 'dress', '#7d3550', {
    neck: 'vee',
    sleeve: 'long',
    ...shape({ hem: 0.765, waist: 1, sleeve: 0.7, skirt: A_LINE, folds: [7, 0.035] }, 'wrap'),
  }),
  one('dress', 'dr-shirt', 'เชิ้ตเดรส', HER, 'dress', '#dfe5e8', {
    neck: 'collar',
    sleeve: 'long',
    buttons: true,
    ...shape(
      {
        hem: 0.74,
        waist: 0.8,
        skirt: [
          [0, 1.08],
          [1, 1.25],
        ],
        folds: [5, 0.02],
      },
      'belt',
    ),
  }),
  one('dress', 'dr-tee', 'เดรสเสื้อยืด', HER, 'dress', '#8c9196', {
    neck: 'round',
    sleeve: 'short',
    ...shape({
      hem: 0.655,
      waist: 0,
      skirt: [
        [0, 1.1],
        [1, 1.12],
      ],
      folds: [0, 0],
    }),
  }),
  one('dress', 'dr-knit', 'เดรสไหมพรมคอเต่า', HER, 'dress', '#a58d74', {
    neck: 'high',
    sleeve: 'long',
    fit: 'slim',
    ...shape({
      hem: 0.78,
      waist: 0.75,
      skirt: [
        [0, 1.04],
        [1, 1],
      ],
      folds: [0, 0],
    }),
  }),
  one('dress', 'dr-off', 'เดรสเปิดไหล่', HER, 'dress', '#e9d3b8', {
    neck: 'bare',
    sleeve: 'short',
    ...shape({
      hem: 0.76,
      waist: 0.9,
      sleeve: 0.4,
      arm: [
        [0, 1],
        [0.6, 2.8],
        [1, 1.2],
      ],
      skirt: A_LINE,
      folds: [10, 0.04],
    }),
  }),
  one('dress', 'dr-tier', 'เดรสระบายชั้น', HER, 'dress', '#e3a9ae', {
    ...BARE_ARMS,
    neck: 'bare',
    ...shape({
      hem: 0.7,
      waist: 0.3,
      skirt: [
        [0, 1.14],
        [1, 1.46],
      ],
      folds: [13, 0.04],
      tiers: 5,
    }),
  }),
  one('dress', 'dr-drop', 'เดรสเอวต่ำ', HER, 'dress', '#54657d', {
    sleeve: 'short',
    neck: 'boat',
    ...shape({
      hem: 0.74,
      raise: -0.75,
      skirt: [
        [0, 1.1],
        [0.2, 1.18],
        [1, 1.55],
      ],
      folds: [16, 0.045],
    }),
  }),
  one('dress', 'dr-cheongsam', 'กี่เพ้า', HER, 'dress', '#a11f2d', {
    neck: 'high',
    sleeve: 'short',
    fit: 'slim',
    ...shape(
      {
        hem: 0.79,
        waist: 1,
        sleeve: 0.12,
        stand: 4,
        skirt: PENCIL,
        folds: [0, 0],
        shine: 'satin',
      },
      'slit',
    ),
  }),
  one('dress', 'dr-maxi', 'แม็กซี่เดรส', HER, 'dress', '#3f7d7a', {
    ...BARE_ARMS,
    neck: 'vee',
    ...shape({
      hem: 0.95,
      waist: 0.8,
      skirt: [
        [0, 1.08],
        [1, 1.75],
      ],
      folds: [10, 0.045],
    }),
  }),
  one('dress', 'dr-mermaid', 'เดรสหางปลา', HER, 'dress', '#5a2440', {
    ...BARE_ARMS,
    neck: 'bare',
    fit: 'slim',
    ...shape({
      hem: 0.955,
      waist: 1,
      skirt: [
        [0, 1.02],
        [0.48, 0.84],
        [0.66, 0.92],
        [1, 1.9],
      ],
      folds: [10, 0.045],
      shine: 'satin',
    }),
  }),
  one('dress', 'dr-ball', 'ชุดราตรีกระโปรงบาน', HER, 'dress', '#39527a', {
    ...BARE_ARMS,
    neck: 'bare',
    fit: 'slim',
    ...shape({
      hem: 0.96,
      waist: 1,
      skirt: [
        [0, 1.3],
        [0.35, 1.9],
        [1, 2.6],
      ],
      folds: [14, 0.05],
    }),
  }),
];

const JACKET: Cut = { ...FRONT, ...shape({ hem: 0.55 }) };
const suits: Style[] = [
  {
    id: 'su-single',
    group: 'suit',
    name: 'สูทกระดุมแถวเดียว',
    who: BOTH,
    color: '#2b3346',
    parts: [
      { name: 'สูท', kind: 'outer', cut: JACKET },
      { name: 'กางเกงสูท', kind: 'trousers', cut: {} },
    ],
  },
  {
    id: 'su-double',
    group: 'suit',
    name: 'สูทกระดุมสองแถว',
    who: BOTH,
    color: '#5a5d63',
    parts: [
      { name: 'สูทกระดุมสองแถว', kind: 'outer', cut: { ...FRONT, ...shape({ hem: 0.56, ease: 0.6 }, 'double') } },
      { name: 'กางเกงสูท', kind: 'trousers', cut: {} },
    ],
  },
  {
    id: 'su-tuxedo',
    group: 'suit',
    name: 'ทักซิโด้',
    who: BOTH,
    color: '#1d1f24',
    parts: [
      { name: 'ทักซิโด้', kind: 'outer', cut: { ...FRONT, ...shape({ hem: 0.55 }, 'satin') }, accent: '#0f1012' },
      { name: 'กางเกงทักซิโด้', kind: 'trousers', cut: {} },
    ],
  },
  {
    id: 'su-mandarin',
    group: 'suit',
    name: 'สูทคอจีน',
    who: HIM,
    color: '#3d4a44',
    parts: [
      { name: 'สูทคอจีน', kind: 'outer', cut: { ...FRONT, neck: 'high', ...shape({ hem: 0.55, stand: 3 }) } },
      { name: 'กางเกงสูท', kind: 'trousers', cut: {} },
    ],
  },
  {
    id: 'su-waistcoat',
    group: 'suit',
    name: 'เสื้อกั๊กกับกางเกง',
    who: BOTH,
    color: '#6a6f76',
    parts: [
      {
        name: 'เสื้อกั๊กสูท',
        kind: 'outer',
        cut: { ...BARE_ARMS, buttons: true, neck: 'vee', fit: 'slim', ...shape({ hem: 0.465 }) },
      },
      { name: 'กางเกงสูท', kind: 'trousers', cut: {} },
    ],
  },
  {
    id: 'su-pant-wide',
    group: 'suit',
    name: 'สูทกางเกงขากว้าง',
    who: HER,
    color: '#d9cbb3',
    parts: [
      { name: 'เบลเซอร์', kind: 'outer', cut: { ...FRONT, fit: 'loose', ...shape({ hem: 0.56 }) } },
      {
        name: 'กางเกงขากว้าง',
        kind: 'trousers',
        cut: shape({
          hem: 0.968,
          leg: [
            [0, 2.4],
            [0.5, 5],
            [1, 7.6],
          ],
        }),
      },
    ],
  },
  {
    id: 'su-skirt',
    group: 'suit',
    name: 'สูทกระโปรง',
    who: HER,
    color: '#7b5560',
    parts: [
      { name: 'เบลเซอร์', kind: 'outer', cut: { ...FRONT, fit: 'slim', ...shape({ hem: 0.5 }) } },
      { name: 'กระโปรงทรงดินสอ', kind: 'skirt', cut: { fit: 'slim', ...shape({ hem: 0.73, skirt: PENCIL }) } },
    ],
  },
  {
    id: 'su-shorts',
    group: 'suit',
    name: 'สูทขาสั้น',
    who: BOTH,
    color: '#a9b8b0',
    parts: [
      { name: 'เบลเซอร์', kind: 'outer', cut: JACKET },
      { name: 'กางเกงขาสั้น', kind: 'shorts', cut: shape({ hem: 0.68 }) },
    ],
  },
  {
    id: 'su-tweed',
    group: 'suit',
    name: 'ชุดทวีตแจ็กเกตสั้น',
    who: HER,
    color: '#e9dfd6',
    parts: [
      {
        name: 'แจ็กเกตทวีต',
        kind: 'outer',
        cut: { ...FRONT, neck: 'round', ...shape({ hem: 0.45 }, 'patch') },
        pattern: 'check',
        accent: '#b9a7a0',
      },
      {
        name: 'มินิทวีต',
        kind: 'skirt',
        cut: {
          fit: 'slim',
          ...shape({
            hem: 0.625,
            skirt: [
              [0, 1.05],
              [1, 1.14],
            ],
          }),
        },
        pattern: 'check',
        accent: '#b9a7a0',
      },
    ],
  },
  {
    id: 'su-track',
    group: 'suit',
    name: 'ชุดวอร์ม',
    who: BOTH,
    color: '#2f4a6b',
    parts: [
      {
        name: 'เสื้อวอร์ม',
        kind: 'outer',
        cut: { ...FRONT, neck: 'high', ...shape({ hem: 0.515, stand: 4 }, 'zip', 'rib') },
      },
      {
        name: 'กางเกงวอร์ม',
        kind: 'trousers',
        cut: shape(
          {
            hem: 0.94,
            leg: [
              [0, 2],
              [0.5, 2.8],
              [0.9, 2.6],
              [1, 0.6],
            ],
          },
          'rib',
        ),
      },
    ],
  },
];

export const STYLES: Style[] = [
  ...tees,
  ...shirts,
  ...knits,
  ...outers,
  ...trousers,
  ...jeans,
  ...shorts,
  ...shortSkirts,
  ...longSkirts,
  ...dresses,
  ...suits,
];

export interface Paint {
  color: string;
  /** Left out, the style keeps its own. */
  accent?: string;
  pattern?: Pattern;
}

/** What a style does not mention. */
const PLAIN = { fit: 'regular', sleeve: 'short', length: 'regular', buttons: false } as const;

/** The garments of a style in a colour, without ids. */
export function garmentsOf(style: Style, paint: Paint): Omit<Garment, 'id'>[] {
  return style.parts.map(({ name, kind, cut, pattern = 'plain', accent = '#f6f6f3' }) => ({
    name,
    kind,
    color: paint.color,
    accent: paint.accent ?? accent,
    pattern: paint.pattern ?? pattern,
    ...PLAIN,
    ...cut,
    style: style.id,
  }));
}

/** Styles of the same kind, for changing the cut of a garment that is already in the closet. */
export const cutsFor = (kind: Kind): { id: string; name: string; cut: Cut }[] => {
  const slot = slotOf({ kind });
  return STYLES.filter(({ parts }) => parts.length === 1 && slotOf(parts[0]) === slot && parts[0].kind === kind).map(
    ({ id, name, parts }) => ({ id, name, cut: { ...PLAIN, ...parts[0].cut } }),
  );
};

/** Colours to start from: neutrals first, then round the colour wheel. Any other colour can be picked freely. */
export const PALETTE: { hex: string; name: string }[] = [
  { hex: '#f6f5f0', name: 'ขาว' },
  { hex: '#e9dfca', name: 'ครีม' },
  { hex: '#cdb894', name: 'เบจ' },
  { hex: '#a98a62', name: 'น้ำตาลอ่อน' },
  { hex: '#6b4a34', name: 'น้ำตาลเข้ม' },
  { hex: '#c5c8ca', name: 'เทาอ่อน' },
  { hex: '#85898d', name: 'เทา' },
  { hex: '#44484d', name: 'เทาเข้ม' },
  { hex: '#1f2023', name: 'ดำ' },
  { hex: '#f0c9c9', name: 'ชมพูอ่อน' },
  { hex: '#d9798c', name: 'ชมพูกุหลาบ' },
  { hex: '#c22e3e', name: 'แดง' },
  { hex: '#7c2434', name: 'แดงไวน์' },
  { hex: '#b35236', name: 'ส้มอิฐ' },
  { hex: '#e2843f', name: 'ส้ม' },
  { hex: '#f2c9a0', name: 'พีช' },
  { hex: '#e6b93f', name: 'เหลืองมัสตาร์ด' },
  { hex: '#f3e6a2', name: 'เหลืองอ่อน' },
  { hex: '#b7c4a1', name: 'เขียวเสจ' },
  { hex: '#6b7046', name: 'เขียวมะกอก' },
  { hex: '#2f6b4d', name: 'เขียวเข้ม' },
  { hex: '#a9d3c2', name: 'เขียวมินต์' },
  { hex: '#3d8c8c', name: 'เขียวน้ำทะเล' },
  { hex: '#bcd4e6', name: 'ฟ้าอ่อน' },
  { hex: '#5e93c4', name: 'ฟ้า' },
  { hex: '#2d5da8', name: 'น้ำเงิน' },
  { hex: '#26334d', name: 'กรมท่า' },
  { hex: '#c9bfe0', name: 'ม่วงลาเวนเดอร์' },
  { hex: '#7a5a96', name: 'ม่วง' },
  { hex: '#4a2a4f', name: 'ม่วงเข้ม' },
];
