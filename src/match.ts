import { clamp } from './body';
import { applyGrade, chroma, colorName, distance, hexToLab, hue, hueGap, NAMED_COLORS, type Lab } from './color';
import { slotOf, type Light, type Scene } from './data';
import type { ButtonState, Garment, Look, Pattern, Profile, Wearing } from './types';

export interface Context {
  profile: Profile;
  light: Light;
  scene: Scene;
}

export type Part = 'skin' | 'pair' | 'scene' | 'light';

export interface PartScore {
  part: Part;
  label: string;
  score: number;
  note: string;
}

export interface Verdict {
  total: number;
  parts: PartScore[];
}

const WEIGHT: Record<Part, number> = { skin: 0.3, pair: 0.3, scene: 0.25, light: 0.15 };
const NEUTRAL_CHROMA = 15;
const QUIET: Pattern[] = ['plain', 'denim'];

const isWarm = (lab: Lab) => hue(lab) >= 20 && hue(lab) <= 110;
const isCool = (lab: Lab) => hue(lab) >= 170 && hue(lab) <= 330;

export function wearingOf(look: Look, garments: Garment[]): Wearing {
  const find = (id?: string) => (id ? garments.find((garment) => garment.id === id) : undefined);
  const dress = find(look.dressId);
  const wearing: Wearing = dress
    ? { dress, outer: find(look.outerId) }
    : { top: find(look.topId), bottom: find(look.bottomId), outer: find(look.outerId) };
  if (!look.tint) return wearing;
  const recolour = (garment?: Garment): Garment | undefined =>
    garment && { ...garment, color: look.tint as string, pattern: 'plain', photo: undefined };
  return dress ? { ...wearing, dress: recolour(dress) } : { ...wearing, top: recolour(wearing.top) };
}

export const mainPiece = (wearing: Wearing): Garment | undefined => wearing.dress ?? wearing.top ?? wearing.outer;

const pieces = (wearing: Wearing): Garment[] =>
  [wearing.outer, wearing.dress, wearing.top, wearing.bottom].filter((garment) => garment !== undefined);

/** The colour next to the face: an open jacket frames it, so the main piece still leads. */
function scoreSkin(main: Garment, { profile }: Context): PartScore {
  const skin = hexToLab(profile.skin);
  const cloth = hexToLab(main.color);
  const gap = Math.abs(cloth[0] - skin[0]);
  const name = colorName(main.color);
  let score = 58 + Math.min(gap, 42) * 0.8;
  let note = gap > 26 ? `สี${name}ตัดกับสีผิว หน้าดูเด่นขึ้น` : `สี${name}ใกล้ความสว่างของผิว ดูนุ่มแต่ไม่ค่อยเด่น`;

  if (chroma(cloth) >= NEUTRAL_CHROMA && profile.undertone !== 'neutral') {
    const agrees = profile.undertone === 'warm' ? isWarm(cloth) : isCool(cloth);
    const fights = profile.undertone === 'warm' ? isCool(cloth) : isWarm(cloth);
    if (agrees) {
      score += 9;
      note = `สี${name}ไปทางเดียวกับผิวโทน${profile.undertone === 'warm' ? 'อุ่น' : 'เย็น'}`;
    } else if (fights) {
      score -= 8;
      note = `สี${name}อยู่คนละโทนกับผิว อาจทำให้ผิวดูหมองลงเล็กน้อย`;
    }
  }
  if (distance(skin, cloth) < 16) {
    score -= 22;
    note = `สี${name}ใกล้สีผิวมาก ชุดกับผิวจะกลืนกัน`;
  }
  return { part: 'skin', label: 'สีผิว', score: clamp(score, 20, 98), note };
}

function pairHarmony(a: Lab, b: Lab): { score: number; note: string } {
  const plainA = chroma(a) < NEUTRAL_CHROMA;
  const plainB = chroma(b) < NEUTRAL_CHROMA;
  const lightGap = Math.abs(a[0] - b[0]);
  if (plainA && plainB) {
    return lightGap >= 25
      ? { score: 88, note: 'สีพื้นเข้มคู่อ่อน ใส่ง่ายและดูสะอาด' }
      : { score: 74, note: 'สีพื้นน้ำหนักใกล้กัน ดูเรียบ ลองเพิ่มชิ้นที่เข้มหรืออ่อนกว่า' };
  }
  if (plainA || plainB) return { score: 91, note: 'มีสีเด่นชิ้นเดียว อีกชิ้นเป็นสีพื้น ลงตัว' };
  const gap = hueGap(a, b);
  if (gap < 30) return { score: lightGap > 15 ? 89 : 78, note: 'โทนเดียวกัน ดูกลมกลืน' };
  if (gap < 65) return { score: 80, note: 'สีข้างเคียงกัน เข้ากันแบบนุ่มๆ' };
  const loud = chroma(a) > 45 && chroma(b) > 45;
  if (gap > 140) {
    return loud
      ? { score: 64, note: 'สีคู่ตรงข้ามที่สดทั้งคู่ สะดุดตาแต่แย่งกันเด่น' }
      : { score: 83, note: 'สีคู่ตรงข้ามแบบไม่สดเกินไป ตัดกันพอดี' };
  }
  return { score: loud ? 46 : 62, note: 'สองสีนี้ไม่ค่อยส่งกัน เปลี่ยนชิ้นหนึ่งเป็นสีพื้นจะง่ายกว่า' };
}

function scorePair(wearing: Wearing): PartScore {
  const worn = pieces(wearing);
  const suit = { score: 92, note: 'เป็นชุดเข้าเซ็ตสีเดียวกัน ดูเป็นชุดเดียว' };
  let worst = { score: 86, note: 'ชิ้นเดียวจบ สีไม่ตีกัน' };
  let sum = 0;
  let count = 0;
  for (let i = 0; i < worn.length; i++) {
    for (let j = i + 1; j < worn.length; j++) {
      const [a, b] = [worn[i], worn[j]];
      const together = a.style !== undefined && a.style === b.style && a.color === b.color;
      const result = together ? suit : pairHarmony(hexToLab(a.color), hexToLab(b.color));
      sum += result.score;
      count += 1;
      if (count === 1 || result.score < worst.score) worst = result;
    }
  }
  const busy =
    new Set(worn.filter(({ pattern }) => !QUIET.includes(pattern)).map(({ style, id }) => style ?? id)).size > 1;
  const score = (count ? (sum / count + worst.score) / 2 : worst.score) - (busy ? 14 : 0);
  return { part: 'pair', label: 'สีชุดเข้ากัน', score, note: busy ? 'มีลายชนกันหลายชิ้น เก็บลายไว้ชิ้นเดียวจะดูนิ่งกว่า' : worst.note };
}

function scoreScene(main: Garment, { light, scene }: Context): PartScore {
  const cloth = hexToLab(applyGrade(main.color, light.subject));
  const gaps = scene.behind.map((hex) => distance(cloth, hexToLab(applyGrade(hex, light.scene))));
  const gap = Math.min(...gaps) * 0.7 + (gaps.reduce((sum, value) => sum + value, 0) / gaps.length) * 0.3;
  const name = colorName(main.color);
  const score = clamp(32 + gap * 1.45, 25, 96);
  let note = `สี${name}แยกจากฉาก${scene.name}ชัด ตัวเด่นในรูป`;
  if (score < 60) note = `สี${name}กลืนกับฉาก${scene.name} ตัวจะจมไปกับพื้นหลัง`;
  else if (score < 75) note = `สี${name}แยกจากฉาก${scene.name}พอเห็น แต่ไม่โดด`;
  return { part: 'scene', label: 'เด่นจากฉาก', score, note };
}

function scoreLight(main: Garment, { light }: Context): PartScore {
  const before = hexToLab(main.color);
  const after = hexToLab(applyGrade(main.color, light.subject));
  const name = colorName(main.color);
  let score = 88;
  let note = `สี${name}ยังเห็นเป็นสีเดิมใน${light.name}`;
  if (after[0] > 97) {
    score = 52;
    note = `สี${name}เสี่ยงสว่างจนลายผ้าหายใน${light.name} ลดแสงกล้องลงเล็กน้อย`;
  } else if (after[0] < 14) {
    score = 54;
    note = `สี${name}จะดำจมใน${light.name} ยืนใกล้โคมหรือหน้าร้านช่วยได้`;
  } else if (light.id === 'evening' && isWarm(before) && chroma(before) > NEUTRAL_CHROMA) {
    score = 95;
    note = `${light.name}ทำให้สี${name}ดูอิ่มขึ้น`;
  } else if (light.id === 'evening' && isCool(before) && chroma(before) > NEUTRAL_CHROMA) {
    score = 68;
    note = `${light.name}อมส้ม ทำให้สี${name}ดูหม่นลง`;
  } else if (light.id === 'cloudy' && chroma(before) > 35) {
    score = 94;
    note = `${light.name}ไม่มีเงาแข็ง สี${name}จึงเป็นจุดเด่นของรูป`;
  } else if (light.id === 'cloudy' && chroma(before) < 8 && after[0] > 35 && after[0] < 85) {
    score = 66;
    note = `สี${name}จะดูแบนใน${light.name} เพิ่มชิ้นที่มีสีสักชิ้น`;
  }
  return { part: 'light', label: 'เข้ากับแสง', score, note };
}

export function judge(wearing: Wearing, context: Context): Verdict | undefined {
  const main = mainPiece(wearing);
  if (!main) return undefined;
  const parts = [
    scoreSkin(main, context),
    scorePair(wearing),
    scoreScene(main, context),
    scoreLight(main, context),
  ].map((part) => ({ ...part, score: Math.round(part.score) }));
  return { total: Math.round(parts.reduce((sum, part) => sum + part.score * WEIGHT[part.part], 0)), parts };
}

export interface ColorIdea {
  hex: string;
  name: string;
  total: number;
}

/** Colours that would score best on the main piece, keeping everything else. */
export function colorIdeas(wearing: Wearing, context: Context, count = 4): ColorIdea[] {
  const main = mainPiece(wearing);
  if (!main) return [];
  const slot = slotOf(main);
  const ranked = NAMED_COLORS.map((color) => {
    const tried: Wearing = { ...wearing, [slot]: { ...main, color: color.hex, pattern: 'plain' } };
    return { ...color, total: judge(tried, context)?.total ?? 0 };
  }).sort((a, b) => b.total - a.total);
  const picked: ColorIdea[] = [];
  for (const idea of ranked) {
    const lab = hexToLab(idea.hex);
    if (picked.every((other) => distance(hexToLab(other.hex), lab) > 28)) picked.push(idea);
    if (picked.length === count) break;
  }
  return picked;
}

export interface ButtonAdvice {
  state: ButtonState;
  garment: string;
  title: string;
  why: string;
}

/** The button state acts on the outermost piece that has buttons. */
export function buttonPiece(wearing: Wearing): Garment | undefined {
  if (wearing.outer?.buttons) return wearing.outer;
  if (wearing.top?.buttons) return wearing.top;
  return undefined;
}

export function buttonAdvice(wearing: Wearing, context: Context): ButtonAdvice | undefined {
  const piece = buttonPiece(wearing);
  if (!piece) return undefined;
  const { profile, scene, light } = context;
  const advise = (state: ButtonState, title: string, why: string) => ({ state, title, why, garment: piece.name });

  if (slotOf(piece) === 'outer') {
    const zip = piece.shape?.details?.some((detail) => detail === 'zip' || detail === 'biker');
    if (light.id === 'night' || light.id === 'cloudy') {
      return advise(
        'closed',
        zip ? 'รูดซิปเสื้อคลุม' : 'กลัดเสื้อคลุม',
        `${light.name}เห็นรายละเอียดด้านในน้อย ทรงที่กลัดแล้วอ่านง่ายกว่าในรูป`,
      );
    }
    return advise('open', zip ? 'ไม่ต้องรูดซิป' : 'ไม่ต้องกลัด', 'ปล่อยเปิดให้เห็นตัวใน เกิดเส้นแนวตั้งกลางตัว ช่วงตัวดูยาวขึ้น');
  }
  if (piece.fit === 'loose' && (scene.id === 'sea' || scene.id === 'forest' || scene.id === 'mountain')) {
    return advise('open', 'ไม่ต้องกลัด ใส่เสื้อยืดขาวด้านใน', `ตัวหลวมเปิดคลุมจะพลิ้วในฉาก${scene.name} ดูเป็นธรรมชาติ`);
  }
  if (profile.shape === 'shoulder') {
    return advise('relaxed', 'ปลดกระดุมบน 2 เม็ด', 'คอวีพาสายตาเข้ากลางตัว สมดุลกับช่วงไหล่ที่เด่น');
  }
  if (scene.id === 'street' && light.id === 'cloudy') {
    return advise('closed', 'กลัดให้หมด', 'ทรงคมเรียบเข้ากับฉากเมืองและแสงนุ่ม');
  }
  return advise('relaxed', 'ปลดกระดุมบน 1–2 เม็ด', 'เปิดช่วงคอให้ดูยาวขึ้น และไม่เป็นทางการเกินไปในรูปเที่ยว');
}

/** Cropped, very long, flared and ribbed tops are made to hang outside. */
function canTuck({ length, shape }: Garment): boolean {
  const { hem = 0.5, flare, details } = shape ?? {};
  return length !== 'short' && hem > 0.45 && hem < 0.6 && !flare && !details?.includes('rib');
}

/** Wide because the user said so, or because the style is. */
const isWide = ({ fit, shape }: Garment) =>
  fit === 'loose' || Math.max(0, ...(shape?.leg ?? []).map(([, room]) => room)) >= 5;

/** Ends around the middle of the calf. */
const endsAtCalf = ({ length, shape }: Garment) =>
  length === 'regular' && (shape?.hem === undefined || (shape.hem > 0.76 && shape.hem < 0.88));

export interface ShapeTip {
  title: string;
  why: string;
  /** A change the app can make for the user. */
  apply?: Partial<Look>;
}

export function shapeTips(wearing: Wearing, look: Look, { profile }: Context): ShapeTip[] {
  const { top, bottom, dress, outer } = wearing;
  const tips: ShapeTip[] = [];
  const short = profile.height < (profile.figure === 'f' ? 158 : 168);

  if (top && bottom) {
    const tucks = canTuck(top) && look.button !== 'open';
    if (!look.tuck && tucks && (short || isWide(bottom) || bottom.kind === 'skirt')) {
      tips.push({
        title: 'ใส่เสื้อไว้ในขอบเอว',
        why: short ? 'เห็นแนวเอวสูงขึ้น ช่วงขาจึงดูยาวขึ้น' : 'ช่วงล่างมีน้ำหนักอยู่แล้ว เก็บชายเสื้อให้เห็นเอวจะสมดุลกว่า',
        apply: { tuck: true },
      });
    }
    if (top.fit === 'loose' && isWide(bottom)) {
      tips.push({ title: 'ให้หลวมแค่ครึ่งเดียว', why: 'ตอนนี้หลวมทั้งบนและล่าง เปลี่ยนชิ้นหนึ่งเป็นทรงพอดีหรือเข้ารูปจะเห็นทรงชัดขึ้น' });
    }
    if (profile.shape === 'hip' && bottom.fit === 'slim') {
      tips.push({ title: 'ลองท่อนล่างทรง A หรือขาตรง', why: 'ผ้าทิ้งตัวจากสะโพกลงมาเป็นเส้นเดียว ช่วงล่างดูต่อเนื่อง' });
    }
    if (profile.shape === 'straight' && !look.tuck && !outer && top.fit !== 'slim') {
      tips.push({ title: 'เพิ่มเสื้อคลุมหรือเข็มขัด', why: 'ช่วยสร้างแนวเอวให้ทรงตรงมีมิติมากขึ้น' });
    }
  }
  if (profile.shape === 'middle') {
    tips.push({ title: 'เลือกผ้าทิ้งตัว ไม่รัดช่วงกลาง', why: 'เสื้อทรงพอดีคู่กับเสื้อคลุมเปิดหน้า ให้เส้นแนวตั้งที่ต่อเนื่อง' });
  }
  if (dress && endsAtCalf(dress) && short) {
    tips.push({ title: 'เดรสยาวเหนือเข่าหรือยาวถึงข้อเท้า', why: 'ความยาวกลางน่องตัดช่วงขาตรงจุดที่กว้าง ขาจะดูสั้นลง' });
  }
  if (tips.length === 0) tips.push({ title: 'ทรงนี้สมดุลแล้ว', why: 'สัดส่วนบนกับล่างรับกันดี ไม่ต้องปรับเพิ่ม' });
  return tips.slice(0, 3);
}

export interface SetMatch {
  look: Look;
  total: number;
}

/** Best combinations: sets with the user's own clothes first, and each main piece at most twice. */
export function matchSets(garments: Garment[], context: Context, count = 8): SetMatch[] {
  const bySlot = (slot: string) => garments.filter((garment) => slotOf(garment) === slot);
  const outers = [undefined, ...bySlot('outer')];
  const found: SetMatch[] = [];
  const add = (look: Look) => {
    const verdict = judge(wearingOf(look, garments), context);
    if (verdict) found.push({ look, total: verdict.total });
  };
  for (const outer of outers) {
    const button: ButtonState = outer ? 'open' : 'relaxed';
    for (const top of bySlot('top')) {
      for (const bottom of bySlot('bottom')) {
        const tuck = canTuck(top) && (bottom.kind === 'skirt' || isWide(bottom));
        add({ topId: top.id, bottomId: bottom.id, outerId: outer?.id, button, tuck });
      }
    }
    for (const dress of bySlot('dress')) add({ dressId: dress.id, outerId: outer?.id, button, tuck: false });
  }
  const own = new Set(garments.filter((garment) => !garment.sample).map((garment) => garment.id));
  const hasOwn = ({ topId, bottomId, dressId, outerId }: Look) =>
    [topId, bottomId, dressId, outerId].some((id) => id !== undefined && own.has(id));
  const used = new Map<string, number>();
  return found
    .sort((a, b) => Number(hasOwn(b.look)) - Number(hasOwn(a.look)) || b.total - a.total)
    .filter(({ look }) => {
      const id = look.topId ?? look.dressId ?? '';
      const times = used.get(id) ?? 0;
      used.set(id, times + 1);
      return times < 2;
    })
    .slice(0, count);
}
