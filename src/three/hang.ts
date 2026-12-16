import { clamp, type Body } from '../body';
import { has, shapeOf } from '../shapes';
import type { Garment } from '../types';
import type { Piece } from './assemble';
import { AROUND, drape, follow, Shell, type Hang } from './drape';
import { armRings, build, legSolid, torsoSolid, type Mesh, type Solid } from './solid';
import type { Trims } from './trims';

/*
 * Which parts of every garment are held and which hang freely, and the order in which the pieces are draped: from the
 * inside out, so each one lies on the real folds of the one beneath it.
 */

/** The surfaces of one piece, ready to be drawn. Paired parts are the right half. */
export interface Surfaces {
  trunk: Mesh;
  sleeve?: Mesh;
  trims?: Omit<Trims, 'edges'>;
}

/** Rises from 0 at `from` to 1 at `to`, in whichever direction they lie. */
const ramp = (value: number, from: number, to: number) => {
  const share = clamp((value - from) / (to - from), 0, 1);
  return share * share * (3 - 2 * share);
};

function stiffness(garment: Garment): number {
  const { shine, folds, tiers } = shapeOf(garment);
  if (has(garment, 'quilt')) return 1;
  if (shine === 'leather') return 0.8;
  if (shine === 'satin') return 0.02;
  // Ruffles stand out because each one is gathered into the next.
  if (tiers) return 0.9;
  // Pleats are pressed in.
  if (folds && folds[0] > 14) return 0.5;
  if (garment.kind === 'outer') return garment.neck === 'hood' || has(garment, 'rib') ? 0.35 : 0.75;
  if (garment.pattern === 'denim') return 0.45;
  return { tee: 0.12, tank: 0.1, shirt: 0.16, knit: 0.35, trousers: 0.3, shorts: 0.35, skirt: 0.1, dress: 0.08 }[
    garment.kind
  ];
}

/** Ruffles and padding are part of the cut; they would only be pulled flat. */
const stays = (garment: Garment) => has(garment, 'quilt');

function topHang(body: Body, { garment, tucked, trunk }: Piece): Hang {
  const bust = -body.y.bust;
  const waist = -body.y.waist;
  const hem = trunk.from;
  const ribbed = has(garment, 'rib') && garment.kind !== 'dress';
  const held = tucked ? waist + 0.5 : ribbed ? hem + 4.5 : -Infinity;
  const belt = has(garment, 'belt') ? waist : undefined;
  return {
    stiff: stiffness(garment),
    spare: ribbed ? 0.05 : tucked ? 0.02 : 0,
    free: (y) =>
      ramp(y, bust + 7, bust - 3) *
      (held === -Infinity ? 1 : ramp(y, held, held + (tucked ? 10 : 5))) *
      (belt === undefined ? 1 : ramp(Math.abs(y - belt), 2, 6)),
  };
}

function skirtHang({ garment, trunk }: Piece): Hang {
  const track = shapeOf(garment).skirt ?? [];
  // A hem much narrower than the skirt above it is gathered in.
  const gathered = track.length > 0 && track[track.length - 1][1] < Math.max(...track.map(([, half]) => half)) * 0.8;
  return {
    stiff: stiffness(garment),
    spare: gathered ? 0.1 : 0,
    free: (y) => ramp(y, trunk.to - 3.8, trunk.to - 9) * (gathered ? ramp(y, trunk.from + 1, trunk.from + 5) : 1),
  };
}

function trouserHang(body: Body, { garment, trunk }: Piece): Hang {
  const crotch = -body.y.crotch;
  const track = shapeOf(garment).leg ?? [];
  // Joggers and harem trousers end in elastic, which holds the cloth up; all others hang down to an open hem.
  const elastic = has(garment, 'rib') || (track.length > 0 && track[track.length - 1][1] < 1 && track[0][1] > 3);
  return {
    stiff: stiffness(garment),
    spare: elastic ? 0.04 : 0,
    half: true,
    free: (y) => ramp(y, crotch + 4, crotch - 8) * (elastic ? ramp(y, trunk.from + 3, trunk.from + 7) : 1),
  };
}

function sleeveHang(body: Body, { garment }: Piece, sleeve: Solid): Hang {
  const [joint, , elbow] = body.arm;
  const top = Math.min(sleeve.to, -joint.y);
  const long = sleeve.from < -elbow.y - 6;
  const { arm: rooms } = shapeOf(garment);
  const bell = rooms !== undefined && rooms[rooms.length - 1][1] > 4;
  // Only a cuff holds the spare length up; other sleeves hang straight down to an open end.
  const button = garment.kind === 'shirt' || garment.neck === 'collar' || rooms !== undefined;
  const cuffed = long && !bell && (has(garment, 'rib') || (button && garment.kind !== 'outer'));
  const cuff = has(garment, 'rib') ? 4.5 : garment.kind === 'shirt' ? 5.6 : 0.5;
  return {
    stiff: stiffness(garment),
    spare: cuffed ? (garment.kind === 'knit' || garment.kind === 'outer' ? 0.03 : 0.045) : 0,
    free: (y) => ramp(y, top - 1, top - 9) * (cuffed ? ramp(y, sleeve.from + cuff, sleeve.from + cuff + 4) : 1),
  };
}

export const mirror = (mesh: Mesh): Mesh => {
  const flip = (source: Float32Array, size: number) => source.map((value, i) => (i % size === 0 ? -value : value));
  const turn = (index: number[]) => index.map((_, i) => index[i - (i % 3) + [0, 2, 1][i % 3]]);
  return {
    positions: flip(mesh.positions, 3),
    flat: flip(mesh.flat, 2),
    front: turn(mesh.front),
    back: turn(mesh.back),
    normals: mesh.normals && flip(mesh.normals, 3),
  };
};

/** Threads need squares of about a centimetre. */
const fine = (solid: Solid): Solid => ({
  ...solid,
  around: AROUND,
  rows: Math.max(solid.rows, Math.round((solid.to - solid.from) / 1.1)),
});

/** The cut of every piece without any weight in it: quick to make, for while the cloth is still being draped. */
export const smooth = (pieces: Piece[]): Surfaces[] =>
  pieces.map(({ trunk, sleeve, trims }) => ({ trunk: build(trunk), sleeve: sleeve && build(sleeve), trims }));

/** Drapes a whole outfit. */
export function hangAll(body: Body, pieces: Piece[]): Surfaces[] {
  // Two shapes for the thigh: the one that flows into the hips, and the skin as it is drawn.
  const leg = build(legSolid(body));
  const thigh = build({ ...legSolid(body), half: undefined, to: -body.y.crotch });
  // Everything on the body so far, in the three places cloth can hang around.
  const round = {
    trunk: [build(torsoSolid(body)), leg, mirror(leg), thigh, mirror(thigh)],
    leg: [leg, thigh],
    arm: [build(armRings(body))],
  };
  return pieces.map((piece) => {
    const { garment, paired, upper, trims } = piece;
    const solid = fine(piece.trunk);
    const flat = build(solid);
    const still = stays(garment);
    const hang = upper ? topHang(body, piece) : paired ? trouserHang(body, piece) : skirtHang(piece);
    const trunk = still ? flat : drape(flat, solid, hang, new Shell(solid, paired ? round.leg : round.trunk), 0.3);
    if (paired) {
      round.leg.push(trunk);
      round.trunk.push(trunk, mirror(trunk));
    } else round.trunk.push(trunk);

    let sleeve: Mesh | undefined;
    if (piece.sleeve) {
      const limb = fine(piece.sleeve);
      const straight = build(limb);
      sleeve = still ? straight : drape(straight, limb, sleeveHang(body, piece, limb), new Shell(limb, round.arm), 0.3);
      round.arm.push(sleeve);
    }
    const along = (mesh: Mesh) => (still ? mesh : follow(mesh, solid, flat, trunk));
    return {
      trunk,
      sleeve,
      trims: trims && {
        cloth: trims.cloth.map((trim) => ({ ...trim, mesh: along(trim.mesh) })),
        buttons: trims.buttons.map(along),
      },
    };
  });
}
