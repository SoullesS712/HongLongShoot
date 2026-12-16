import { describe, expect, it } from 'vitest';
import { buildBody } from '../body';
import { STYLES, garmentsOf } from '../catalog';
import { DEFAULT_PROFILE, slotOf } from '../data';
import { layersOf, withBasics } from '../outfit';
import type { ButtonState, Figure, Garment, Wearing } from '../types';
import { assemble, pose } from './assemble';
import { Shell } from './drape';
import { hangAll, smooth } from './hang';
import type { Mesh } from './solid';

const wear = (...ids: string[]): Wearing => {
  const wearing: Record<string, Garment> = {};
  for (const id of ids) {
    const style = STYLES.find((one) => one.id === id);
    if (!style) throw new Error(`no style ${id}`);
    for (const garment of garmentsOf(style, { color: style.color })) wearing[slotOf(garment)] = { ...garment, id };
  }
  return wearing;
};

function dress(wearing: Wearing, [figure, height, weight]: [Figure, number, number], button: ButtonState = 'closed') {
  const layers = withBasics(layersOf(wearing, button, false));
  const body = pose(buildBody({ ...DEFAULT_PROFILE, figure, height, weight }), layers);
  const pieces = assemble(body, layers);
  return { body, pieces, hung: hangAll(body, pieces) };
}

const heights = ({ positions }: Mesh) => positions.filter((_, i) => i % 3 === 1);
const lowest = (mesh: Mesh) => heights(mesh).reduce((a, b) => Math.min(a, b));

/** How far, in cm, points lie inside what is worn beneath them. */
function sunk(mesh: Mesh, shell: Shell, below: number): number {
  const points = new Float64Array(mesh.positions);
  const loose = new Float64Array(points.length / 3).map((_, i) => (points[i * 3 + 1] < below ? 1 : 0));
  shell.keepOut(points, new Float64Array(points), loose, 0);
  return points.reduce((most, value, i) => Math.max(most, Math.abs(value - mesh.positions[i])), 0);
}

const breathe = () => new Promise((resolve) => setTimeout(resolve));

describe('hanging cloth', () => {
  it('drapes every style without losing a point or stretching it', async () => {
    const wrong: string[] = [];
    for (const style of STYLES) {
      await breathe();
      const wearing = wear(style.id);
      const { pieces, hung } = dress(wearing, ['f', 162, 54]);
      for (const [i, { trunk, sleeve, trims }] of hung.entries()) {
        const meshes = [trunk, ...(sleeve ? [sleeve] : []), ...(trims?.cloth.map(({ mesh }) => mesh) ?? [])];
        for (const { positions } of meshes) expect(positions.every(Number.isFinite), style.id).toBe(true);
        const drop = pieces[i].trunk.from - lowest(trunk);
        if (drop > 4.5 || drop < -1) wrong.push(`${style.id} hangs ${drop.toFixed(1)} cm lower`);
      }
    }
    expect(wrong).toEqual([]);
  }, 600_000);

  it('keeps each layer outside the one beneath it', async () => {
    const outfits = [
      ['tee-crew', 'je-straight', 'blazer'],
      ['shirt-oxford', 'tr-wide', 'overcoat'],
      ['tee-oversize', 'tr-jogger', 'denim-jacket'],
      ['cami', 'sk-circle', 'cardigan'],
      ['dr-ball', 'biker'],
      ['dr-slip', 'trench'],
    ];
    for (const ids of outfits) {
      for (const size of [
        ['f', 162, 54],
        ['m', 190, 60],
        ['f', 150, 95],
      ] as [Figure, number, number][]) {
        await breathe();
        const { body, pieces, hung } = dress(wear(...ids), size);
        for (let i = 1; i < hung.length; i++) {
          // Trouser legs lie inside a skirt or coat; the seat is held, not draped.
          if (pieces[i].paired) continue;
          const shell = new Shell(
            pieces[i].trunk,
            hung.slice(0, i).map(({ trunk }) => trunk),
          );
          expect(sunk(hung[i].trunk, shell, -body.y.bust - 4), `${ids.join(' ')} ${size}`).toBeLessThan(0.8);
        }
      }
    }
  }, 600_000);

  it('turns the flare of a skirt into folds', () => {
    const { pieces, hung } = dress(wear('tee-crew', 'sk-circle'), ['f', 162, 54]);
    const skirt = pieces.findIndex(({ garment }) => garment.kind === 'skirt');
    const reach = (mesh: Mesh) => {
      const low = lowest(mesh);
      const far: number[] = [];
      for (let at = 0; at < mesh.positions.length; at += 3) {
        const [x, y, z] = mesh.positions.subarray(at, at + 3);
        if (y < low + 4) far.push(Math.hypot(x, z));
      }
      return Math.max(...far) - Math.min(...far);
    };
    expect(reach(hung[skirt].trunk)).toBeGreaterThan(reach(smooth(pieces)[skirt].trunk) + 2);
  });

  it('gives the same folds every time', () => {
    const outfit = () => dress(wear('dr-aline'), ['f', 162, 54]).hung[0].trunk.positions;
    expect(outfit()).toEqual(outfit());
  });
});
