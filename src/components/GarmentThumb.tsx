import { useId } from 'react';
import { buildBody } from '../body';
import { DEFAULT_PROFILE, slotOf } from '../data';
import { drawBottom, drawTop, sleeveLine } from '../shapes';
import type { Garment } from '../types';
import { Sleeves, Trunk } from './Figure';

const BODY = buildBody(DEFAULT_PROFILE);

/** The garment on its own: the user's photo when there is one, otherwise the drawing. */
export function GarmentThumb({ garment }: { garment: Garment }) {
  const uid = `t${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  if (garment.photo) return <img className="thumb-art" src={garment.photo.src} alt="" />;
  const slot = slotOf(garment);
  const drawing = slot === 'bottom' ? drawBottom(BODY, garment) : drawTop(BODY, garment, 'closed', false);
  const { half } = drawing.box;
  const top = garment.neck === 'straps' ? BODY.y.shoulder - 3 : drawing.box.top;
  const sleeve = drawing.sleeve ? (sleeveLine(BODY, garment).pop()?.y ?? 0) + 1 : -Infinity;
  const bottom = Math.max(drawing.box.bottom, sleeve);
  const width = Math.max(half * 2, slot === 'bottom' ? 0 : 60) + 8;
  return (
    <svg className="thumb-art" viewBox={`${-width / 2} ${top - 6} ${width} ${bottom - top + 10}`} aria-hidden="true">
      <Trunk uid={uid} name="thumb" garment={garment} drawing={drawing} />
      <Sleeves uid={uid} name="thumb" garment={garment} drawing={drawing} />
    </svg>
  );
}
