import * as THREE from 'three';
import { buildBody } from '../body';
import { hexToLab, shade } from '../color';
import { layersOf, withBasics } from '../outfit';
import { has } from '../shapes';
import type { ButtonState, Garment, Profile, Wearing } from '../types';
import { fabricOf, sleeveCloth, trimTexture, trunkCloth, type Area, type Cloth, type ClothJob } from './cloth';
import { assemble, cutOf, pose, type Piece } from './assemble';
import { mannequin } from './mannequin';
import { build, type Mesh } from './solid';

/** How matt a cloth is. */
const ROUGH = { leather: 0.45, satin: 0.52 };
const roughOf = ({ shape }: Garment, usual: number) => (shape?.shine ? ROUGH[shape.shine] : usual);

export interface Outfit {
  profile: Profile;
  wearing: Wearing;
  button: ButtonState;
  tuck: boolean;
}

export interface BuiltFigure {
  group: THREE.Group;
  dispose: () => void;
}

/** Widest point and vertical range of a mesh in flat garment coordinates. */
function areaOf(meshes: Mesh[]): Area {
  const area = { half: 1, top: -Infinity, bottom: Infinity };
  for (const { flat } of meshes) {
    for (let i = 0; i < flat.length; i += 2) {
      area.half = Math.max(area.half, Math.abs(flat[i]));
      area.top = Math.max(area.top, flat[i + 1]);
      area.bottom = Math.min(area.bottom, flat[i + 1]);
    }
  }
  return { half: area.half + 0.5, top: area.top + 0.5, bottom: area.bottom - 0.5 };
}

function geometryOf(mesh: Mesh, area?: Area): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(mesh.positions, 3));
  if (area) {
    const uv = new Float32Array(mesh.flat.length);
    for (let i = 0; i < uv.length; i += 2) {
      uv[i] = (mesh.flat[i] + area.half) / (area.half * 2);
      uv[i + 1] = (mesh.flat[i + 1] - area.bottom) / (area.top - area.bottom);
    }
    geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  }
  geometry.setIndex([...mesh.front, ...mesh.back]);
  geometry.addGroup(0, mesh.front.length, 0);
  geometry.addGroup(mesh.front.length, mesh.back.length, 1);
  geometry.computeVertexNormals();
  const { normals } = mesh;
  if (normals) {
    const target = geometry.getAttribute('normal');
    for (let i = 0; i < target.count; i++) {
      const [x, y, z] = normals.subarray(i * 3, i * 3 + 3);
      if (x || y || z) target.setXYZ(i, x, y, z);
    }
  }
  return geometry;
}

/** The left limb: mirrored positions with the triangles turned round so they still face outwards. */
function mirror(mesh: Mesh): Mesh {
  const flip = (source: Float32Array, size: number) => source.map((value, i) => (i % size === 0 ? -value : value));
  const turn = (index: number[]) => index.map((_, i) => index[i - (i % 3) + [0, 2, 1][i % 3]]);
  return {
    positions: flip(mesh.positions, 3),
    flat: flip(mesh.flat, 2),
    front: turn(mesh.front),
    back: turn(mesh.back),
    normals: mesh.normals && flip(mesh.normals, 3),
  };
}

export async function buildFigure({ profile, wearing, button, tuck }: Outfit): Promise<BuiltFigure> {
  const layers = withBasics(layersOf(wearing, button, tuck));
  const body = pose(buildBody(profile), layers);
  const pieces = assemble(body, layers);
  const group = new THREE.Group();
  const trash: { dispose: () => void }[] = [];
  const keep = <T extends { dispose: () => void }>(item: T): T => {
    trash.push(item);
    return item;
  };

  const add = (geometry: THREE.BufferGeometry, material: THREE.Material | THREE.Material[]) => {
    const mesh = new THREE.Mesh(keep(geometry), material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  };
  const addMesh = (mesh: Mesh, material: THREE.Material, both = false, area?: Area) => {
    add(geometryOf(mesh, area), [material, material]);
    if (both) add(geometryOf(mirror(mesh), area), [material, material]);
  };
  const clothOf = ({ map, normal }: Cloth, garment: Garment) =>
    keep(
      new THREE.MeshStandardMaterial({
        map: keep(map),
        normalMap: normal,
        roughness: roughOf(garment, 0.92),
        side: THREE.DoubleSide,
        alphaTest: 0.5,
        // Smooth edges where the neck and front are cut out.
        alphaToCoverage: true,
      }),
    );

  const addPiece = async ({ garment, upper, button: state, tucked, trunk, paired, sleeve, trims }: Piece) => {
    const mesh = build(trunk);
    const meshes = paired ? [mesh, mirror(mesh)] : [mesh];
    const job: ClothJob = { garment, body, area: areaOf(meshes), button: state, tucked, upper };
    const cut = upper ? cutOf(body, garment, state, trunk) : undefined;
    const fabric = await fabricOf(job, trunk, paired);
    const sides = trunkCloth(job, fabric, cut, trims?.edges);
    const materials = sides.map((side) => clothOf(side, garment));
    for (const part of meshes) add(geometryOf(part, job.area), materials);

    if (sleeve) {
      const right = build(sleeve);
      const area = areaOf([right]);
      addMesh(right, clothOf(sleeveCloth({ ...job, area }, fabric), garment), true, area);
    }
    for (const { mesh: trim, paired: both, facing } of trims?.cloth ?? []) {
      const area = areaOf([trim]);
      // The lapels of a dinner jacket are faced with satin.
      const satin = facing && has(garment, 'satin');
      const lined = satin ? { ...garment, color: garment.accent, pattern: 'plain' as const } : garment;
      const map = keep(trimTexture(lined, area, satin ? undefined : fabric));
      const roughness = satin ? ROUGH.satin : roughOf(garment, 0.9);
      addMesh(trim, keep(new THREE.MeshStandardMaterial({ map, roughness, side: THREE.DoubleSide })), both, area);
    }
    // A photo shows its own buttons.
    if (trims?.buttons.length && (garment.flat || !garment.photo)) {
      const dark = hexToLab(garment.color)[0] < 45;
      const material = keep(
        new THREE.MeshStandardMaterial({ color: shade(garment.color, dark ? 0.32 : -0.16), roughness: 0.35 }),
      );
      for (const disc of trims.buttons) addMesh(disc, material);
    }
  };

  const addBody = () => {
    const skin = keep(new THREE.MeshStandardMaterial({ color: profile.skin, roughness: 0.46 }));
    const lowest = pieces.find((piece) => !piece.upper || piece.garment.kind === 'dress') as Piece;
    const sleeves = pieces.flatMap((piece) => piece.sleeve?.from ?? []);
    const last = pieces.filter((piece) => piece.upper).pop();
    const covered = sleeves.length > 0 && last?.garment.neck !== 'bare';
    const sleeve = covered ? Math.min(...sleeves) : undefined;
    for (const { mesh, paired } of mannequin(body, { sleeve, hem: lowest.trunk.from })) addMesh(mesh, skin, paired);
  };

  for (const piece of pieces) await addPiece(piece);
  addBody();

  return { group, dispose: () => trash.forEach((item) => item.dispose()) };
}
