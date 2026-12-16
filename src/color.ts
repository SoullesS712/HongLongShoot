export type Rgb = [number, number, number];
export type Lab = [number, number, number];

/** How a light changes a colour: channel tint, then contrast around mid grey. Channels are 0..1 sRGB. */
export interface Grade {
  tint: Rgb;
  contrast: number;
}

export function hexToRgb(hex: string): Rgb {
  const value = Number.parseInt(hex.slice(1), 16);
  return [((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255];
}

export function rgbToHex(rgb: Rgb): string {
  const part = (channel: number) =>
    Math.round(Math.min(1, Math.max(0, channel)) * 255)
      .toString(16)
      .padStart(2, '0');
  return `#${part(rgb[0])}${part(rgb[1])}${part(rgb[2])}`;
}

export function rgbToLab(rgb: Rgb): Lab {
  const [r, g, b] = rgb.map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047);
  const y = f(0.2126 * r + 0.7152 * g + 0.0722 * b);
  const z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

export const hexToLab = (hex: string): Lab => rgbToLab(hexToRgb(hex));

export const chroma = (lab: Lab) => Math.hypot(lab[1], lab[2]);

export const hue = (lab: Lab) => ((Math.atan2(lab[2], lab[1]) * 180) / Math.PI + 360) % 360;

export function hueGap(a: Lab, b: Lab): number {
  const gap = Math.abs(hue(a) - hue(b));
  return gap > 180 ? 360 - gap : gap;
}

export const distance = (a: Lab, b: Lab) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

export function applyGrade(hex: string, grade: Grade): string {
  const offset = 0.5 - 0.5 * grade.contrast;
  const rgb = hexToRgb(hex).map((channel, i) => channel * grade.tint[i] * grade.contrast + offset) as Rgb;
  return rgbToHex(rgb);
}

/** The same grade as an SVG feColorMatrix, so the picture and the score agree. */
export function gradeMatrix({ tint, contrast }: Grade): string {
  const offset = 0.5 - 0.5 * contrast;
  const row = (index: number) => [0, 1, 2].map((i) => (i === index ? tint[index] * contrast : 0)).join(' ');
  return `${row(0)} 0 ${offset} ${row(1)} 0 ${offset} ${row(2)} 0 ${offset} 0 0 0 1 0`;
}

export function shade(hex: string, amount: number): string {
  const target = amount < 0 ? 0 : 1;
  const rgb = hexToRgb(hex).map((channel) => channel + (target - channel) * Math.abs(amount)) as Rgb;
  return rgbToHex(rgb);
}

export const NAMED_COLORS: ReadonlyArray<{ name: string; hex: string }> = [
  { name: 'ขาว', hex: '#f6f6f3' },
  { name: 'ครีม', hex: '#efe4cd' },
  { name: 'เบจ', hex: '#cdb896' },
  { name: 'น้ำตาล', hex: '#7a5236' },
  { name: 'เทาอ่อน', hex: '#c3c6c8' },
  { name: 'เทาเข้ม', hex: '#55595d' },
  { name: 'ดำ', hex: '#1d1e20' },
  { name: 'กรมท่า', hex: '#24324f' },
  { name: 'ยีนส์', hex: '#4f6f93' },
  { name: 'ฟ้า', hex: '#a5c6de' },
  { name: 'น้ำเงิน', hex: '#2e5fb3' },
  { name: 'เขียวน้ำทะเล', hex: '#2f7f7d' },
  { name: 'เขียวเสจ', hex: '#9fae8f' },
  { name: 'เขียวมะกอก', hex: '#666b3c' },
  { name: 'เขียวเข้ม', hex: '#24543d' },
  { name: 'เหลืองมัสตาร์ด', hex: '#d1a133' },
  { name: 'เหลืองอ่อน', hex: '#f2df8e' },
  { name: 'ส้ม', hex: '#dd7a35' },
  { name: 'แดงอิฐ', hex: '#a9472f' },
  { name: 'แดง', hex: '#c22f33' },
  { name: 'เบอร์กันดี', hex: '#6d2537' },
  { name: 'ชมพูอ่อน', hex: '#ecc3c5' },
  { name: 'ชมพูเข้ม', hex: '#cf4f7b' },
  { name: 'ม่วงอ่อน', hex: '#b9a8d1' },
  { name: 'ม่วง', hex: '#64437f' },
];

const NAMED_LABS = NAMED_COLORS.map((color) => ({ name: color.name, lab: hexToLab(color.hex) }));

export function colorName(hex: string): string {
  const lab = hexToLab(hex);
  return NAMED_LABS.reduce((best, color) => (distance(color.lab, lab) < distance(best.lab, lab) ? color : best)).name;
}

/** Main colours of a list of pixels, largest group first (k-means in Lab). */
export function mainColors(pixels: Rgb[], groups = 3): { hex: string; share: number }[] {
  if (pixels.length === 0) return [];
  const labs = pixels.map(rgbToLab);
  const order = labs.map((_, index) => index).sort((a, b) => labs[a][0] - labs[b][0]);
  let centers = Array.from({ length: groups }, (_, g) => labs[order[Math.floor(((g + 0.5) / groups) * order.length)]]);
  let owner: number[] = [];
  for (let round = 0; round < 8; round++) {
    owner = labs.map((lab) => {
      let best = 0;
      for (let g = 1; g < groups; g++) if (distance(lab, centers[g]) < distance(lab, centers[best])) best = g;
      return best;
    });
    centers = centers.map((center, g) => {
      const mine = labs.filter((_, index) => owner[index] === g);
      if (mine.length === 0) return center;
      return [0, 1, 2].map((axis) => mine.reduce((sum, lab) => sum + lab[axis], 0) / mine.length) as Lab;
    });
  }
  return centers
    .map((_, g) => {
      const mine = pixels.filter((__, index) => owner[index] === g);
      const mean = [0, 1, 2].map((axis) => mine.reduce((sum, rgb) => sum + rgb[axis], 0) / (mine.length || 1)) as Rgb;
      return { hex: rgbToHex(mean), share: mine.length / pixels.length };
    })
    .filter((group) => group.share > 0)
    .sort((a, b) => b.share - a.share);
}
