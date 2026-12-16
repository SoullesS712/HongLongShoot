import { clamp, type Body } from '../body';
import { necklineOf } from '../shapes';
import type { Layers } from '../outfit';
import type { ButtonState, Garment } from '../types';
import {
  legsEnvelope,
  opposite,
  roomyArm,
  skirtSolid,
  sleeveSolid,
  topSolid,
  torsoSection,
  trouserSolid,
  worn,
  wristOf,
  type Section,
  type Solid,
} from './solid';
import { SHOULDER } from './mannequin';
import { clearing, trimsOf, type Cut, type Trims } from './trims';

export interface Piece {
  garment: Garment;
  upper: boolean;
  button: ButtonState;
  tucked: boolean;
  /** Main part. Trousers are one leg with half of the seat, worn with its mirror image. */
  trunk: Solid;
  paired: boolean;
  /** Right sleeve, left out when the layer above hides it. */
  sleeve?: Solid;
  trims?: Trims;
}

export const cutOf = (body: Body, garment: Garment, button: ButtonState, trunk: Solid, pressed = false): Cut => ({
  body,
  garment,
  button,
  hem: trunk.from,
  neck: Math.max(trunk.section(trunk.to).hw, necklineOf(body, garment, button).x),
  pressed,
});

interface Worn {
  garment: Garment;
  button: ButtonState;
  tucked: boolean;
  gap: number;
  /** Extra room in the sleeve. */
  room: number;
}

const BLEND = 3.5;

/** Wide skirts and coats push relaxed arms outwards. Returns the body in that pose, so hands never sink into cloth. */
export function pose(body: Body, layers: Layers): Body {
  const wrist = wristOf(body);
  const reach = body.height * 0.1;
  let room = Infinity;
  for (const { trunk, paired, garment } of assemble(body, layers, true)) {
    const shape = paired ? legsEnvelope(trunk) : trunk;
    for (let y = wrist.y - reach; y <= wrist.y + 4; y += 2) {
      if (y < shape.from || y > shape.to) continue;
      const pleats = garment.kind === 'skirt' || garment.kind === 'dress' ? 1.035 : 1.01;
      room = Math.min(room, wrist.x - shape.section(y).hw * pleats);
    }
  }
  const push = clamp(3.6 - room, 0, 10);
  if (push === 0) return body;
  const [first] = body.arm;
  const last = body.arm[body.arm.length - 1];
  const arm = body.arm.map((point) => ({ ...point, x: point.x + (push * (point.y - first.y)) / (last.y - first.y) }));
  return { ...body, arm };
}

/**
 * Dresses the body from the inside out. Every piece is shaped over all the pieces already on, so an inner layer can
 * never come through an outer one, whatever the cuts are. `plain` leaves out collars, bands and buttons.
 */
export function assemble(body: Body, layers: Layers, plain = false): Piece[] {
  const pieces: Piece[] = [];
  const arm = roomyArm(body);
  let under: Section = torsoSection(body);

  const addTop = ({ garment, button, tucked, gap, room }: Worn) => {
    const below = pieces.filter((piece) => piece.sleeve);
    const sleeveUnder = below[below.length - 1]?.sleeve;
    const whole = sleeveSolid(body, garment, room, sleeveUnder);
    // Off the shoulders, the sleeve starts level with the top of the bodice.
    const level = -body.y.neck - body.height * 0.006 - necklineOf(body, garment, button).depth;
    const sleeve = whole && garment.neck === 'bare' ? { ...whole, to: level, capTop: false } : whole;
    for (const piece of below) {
      const hidden = sleeve && piece.sleeve && sleeve.from <= piece.sleeve.from + 0.5;
      if (hidden) {
        piece.sleeve = undefined;
        piece.trunk = { ...piece.trunk, melt: undefined };
      }
    }
    const trunk: Solid = {
      ...topSolid(body, garment, { button, tucked, under, gap }),
      melt: sleeve
        ? { into: [sleeve, opposite(sleeve)], reach: BLEND }
        : { into: [arm, opposite(arm)], reach: SHOULDER },
    };
    const pressed = Boolean(layers.outer) && garment !== layers.outer;
    const trims = plain ? undefined : trimsOf(cutOf(body, garment, button, trunk, pressed), trunk, tucked);
    under = worn(under, trunk);
    if (trims && pressed) {
      under = clearing(
        under,
        trims.cloth.map(({ mesh }) => mesh),
      );
    }
    pieces.push({
      garment,
      upper: true,
      button,
      tucked,
      trims,
      paired: false,
      trunk,
      sleeve: sleeve && { ...sleeve, melt: { into: [trunk], reach: BLEND } },
    });
  };

  const addBottom = (garment: Garment) => {
    const skirt = garment.kind === 'skirt';
    const trunk = skirt ? skirtSolid(body, garment, under) : trouserSolid(body, garment, under);
    under = worn(under, skirt ? trunk : legsEnvelope(trunk));
    pieces.push({ garment, upper: false, button: 'closed', tucked: false, paired: !skirt, trunk });
  };

  const { inner, upper, upperButton, bottom, outer, outerButton, tucked } = layers;
  const main = upper && { garment: upper, button: upperButton, tucked, room: 0.5 };
  if (inner) addTop({ garment: inner, button: 'closed', tucked: Boolean(bottom), gap: 0.4, room: 0 });
  if (main && tucked) addTop({ ...main, gap: 0.5 });
  if (bottom) addBottom(bottom);
  if (main && !tucked) addTop({ ...main, gap: 0.7 });
  if (outer) addTop({ garment: outer, button: outerButton, tucked: false, gap: 1, room: 1.7 });

  return pieces;
}
