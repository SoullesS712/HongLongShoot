import type { Body } from '../body';
import { shade } from '../color';
import type { Light } from '../data';
import { layersOf } from '../outfit';
import { armOutline, bodyOutline, drawBottom, drawTop, type GarmentDrawing, shownPhoto } from '../shapes';
import type { ButtonState, Garment, Pattern, Wearing } from '../types';

interface FigureProps {
  uid: string;
  body: Body;
  skin: string;
  wearing: Wearing;
  button: ButtonState;
  tuck: boolean;
  light?: Light;
}

/** Light and dark sides. A mirrored part needs the flipped copy, or its light would come from the wrong side. */
function Shading({ uid, light }: { uid: string; light?: Light }) {
  const strength = light?.modelling ?? 0.14;
  const from = light?.from ?? 0;
  const glow = light?.glow ?? '#ffffff';
  const stops = (side: number) => {
    if (side === 0) {
      return (
        <>
          <stop offset="0" stopColor="#0b0d12" stopOpacity={strength} />
          <stop offset="0.28" stopColor="#0b0d12" stopOpacity="0" />
          <stop offset="0.5" stopColor={glow} stopOpacity={strength * 0.45} />
          <stop offset="0.72" stopColor="#0b0d12" stopOpacity="0" />
          <stop offset="1" stopColor="#0b0d12" stopOpacity={strength} />
        </>
      );
    }
    const at = (offset: number) => (side < 0 ? offset : 1 - offset);
    const list = [
      { offset: at(0), colour: glow, opacity: strength * 1.1 },
      { offset: at(0.36), colour: glow, opacity: 0 },
      { offset: at(0.55), colour: '#0b0d12', opacity: 0 },
      { offset: at(1), colour: '#0b0d12', opacity: strength * 1.15 },
    ].sort((a, b) => a.offset - b.offset);
    return list.map((stop) => (
      <stop key={stop.offset} offset={stop.offset} stopColor={stop.colour} stopOpacity={stop.opacity} />
    ));
  };
  return (
    <defs>
      <linearGradient id={`${uid}-shade`}>{stops(from)}</linearGradient>
      <linearGradient id={`${uid}-shade-flip`}>{stops(-from)}</linearGradient>
    </defs>
  );
}

/** Size of one repeat of a pattern in cm. */
const TILE: Record<Pattern, [number, number]> = {
  plain: [8, 8],
  stripe: [3.4, 8],
  breton: [8, 4.2],
  check: [8, 8],
  dot: [5.6, 5.6],
  denim: [1.4, 1.4],
};

function ClothFill({ id, garment }: { id: string; garment: Garment }) {
  const { pattern, color, accent } = garment;
  if (pattern === 'plain') return null;
  return (
    <defs>
      <pattern
        id={id}
        width={TILE[pattern][0]}
        height={TILE[pattern][1]}
        patternUnits="userSpaceOnUse"
        patternTransform={pattern === 'denim' ? 'rotate(28)' : undefined}
      >
        <rect width="8" height="8" fill={color} />
        {pattern === 'stripe' && <rect width="1" height="8" fill={accent} />}
        {pattern === 'breton' && <rect width="8" height="1.5" fill={accent} />}
        {pattern === 'dot' && (
          <>
            <circle cx="1.4" cy="1.4" r="0.8" fill={accent} />
            <circle cx="4.2" cy="4.2" r="0.8" fill={accent} />
          </>
        )}
        {pattern === 'denim' && <rect width="0.45" height="1.4" fill={accent} opacity="0.55" />}
        {pattern === 'check' && (
          <>
            <rect width="2.4" height="8" fill={accent} opacity="0.6" />
            <rect width="8" height="2.4" fill={accent} opacity="0.6" />
          </>
        )}
      </pattern>
    </defs>
  );
}

function Photo({ garment, drawing }: { garment: Garment; drawing: GarmentDrawing }) {
  const photo = shownPhoto(garment);
  if (!photo) return null;
  const { left, right, src } = photo;
  const { top, bottom, half } = drawing.box;
  const width = (half * 2) / Math.max(0.2, right - left);
  return (
    <image
      href={src}
      x={-half - left * width}
      y={top - 1.5}
      width={width}
      height={bottom - top + 3}
      preserveAspectRatio="none"
    />
  );
}

interface LayerProps {
  uid: string;
  name: string;
  garment: Garment;
  drawing: GarmentDrawing;
}

export function Trunk({ uid, name, garment, drawing }: LayerProps) {
  const id = `${uid}-${name}`;
  const photo = Boolean(garment.photo) && !garment.flat;
  const fill = garment.pattern === 'plain' ? garment.color : `url(#${id}-cloth)`;
  const seam = shade(garment.color, -0.38);
  return (
    <g>
      <ClothFill id={`${id}-cloth`} garment={garment} />
      {photo && (
        <defs>
          <clipPath id={`${id}-clip`}>
            {drawing.trunk.map((path) => (
              <path key={path} d={path} />
            ))}
          </clipPath>
        </defs>
      )}
      {drawing.trunk.map((path) => (
        <path key={path} d={path} fill={fill} />
      ))}
      {photo && (
        <g clipPath={`url(#${id}-clip)`}>
          <Photo garment={garment} drawing={drawing} />
        </g>
      )}
      {drawing.trunk.map((path) => (
        <path key={path} d={path} fill={`url(#${uid}-shade)`} stroke={seam} strokeWidth={0.35} strokeOpacity={0.6} />
      ))}
      {!photo && (
        <>
          <g stroke={seam} strokeWidth={0.45} strokeOpacity={0.45} fill="none" strokeLinecap="round">
            {drawing.lines.map((line) => (
              <path key={line} d={line} />
            ))}
          </g>
          {drawing.buttons.map((button) => (
            <circle
              key={`${button.x}-${button.y}`}
              cx={button.x}
              cy={button.y}
              r={0.62}
              fill={shade(garment.color, -0.25)}
              stroke={seam}
              strokeWidth={0.15}
            />
          ))}
        </>
      )}
      {!photo &&
        drawing.collar &&
        [1, -1].map((side) => (
          <path
            key={side}
            d={drawing.collar}
            transform={side < 0 ? 'scale(-1 1)' : undefined}
            fill={shade(garment.color, 0.06)}
            stroke={seam}
            strokeWidth={0.4}
            strokeOpacity={0.7}
            strokeLinejoin="round"
          />
        ))}
    </g>
  );
}

export function Sleeves({ uid, name, garment, drawing }: LayerProps) {
  if (!drawing.sleeve) return null;
  const fill = garment.pattern === 'plain' ? garment.color : `url(#${uid}-${name}-cloth)`;
  return [1, -1].map((side) => (
    <g key={side} transform={side < 0 ? 'scale(-1 1)' : undefined}>
      <path d={drawing.sleeve} fill={fill} />
      <path
        d={drawing.sleeve}
        fill={`url(#${uid}-shade${side < 0 ? '-flip' : ''})`}
        stroke={shade(garment.color, -0.38)}
        strokeWidth={0.4}
        strokeOpacity={0.6}
      />
    </g>
  ));
}

export function Figure({ uid, body, skin, wearing, button, tuck, light }: FigureProps) {
  const { upper, upperButton, bottom, outer, outerButton, inner, tucked } = layersOf(wearing, button, tuck);

  const upperDrawing = upper && drawTop(body, upper, upperButton, tucked);
  const bottomDrawing = bottom && drawBottom(body, bottom);
  const outerDrawing = outer && drawTop(body, outer, outerButton, false);
  const innerDrawing = inner && drawTop(body, inner, 'closed', Boolean(bottom));

  const arm = armOutline(body);
  const line = shade(skin, -0.35);
  const bottomLayer = bottom && bottomDrawing && (
    <Trunk uid={uid} name="bottom" garment={bottom} drawing={bottomDrawing} />
  );
  const upperLayer = upper && upperDrawing && <Trunk uid={uid} name="upper" garment={upper} drawing={upperDrawing} />;

  return (
    <g>
      <Shading uid={uid} light={light} />
      <path d={bodyOutline(body)} fill={skin} />
      <path d={bodyOutline(body)} fill={`url(#${uid}-shade)`} />
      {inner && innerDrawing && <Trunk uid={uid} name="inner" garment={inner} drawing={innerDrawing} />}
      {tucked ? upperLayer : bottomLayer}
      {tucked ? bottomLayer : upperLayer}
      {[1, -1].map((side) => (
        <g key={side} transform={side < 0 ? 'scale(-1 1)' : undefined}>
          <path d={arm} fill={skin} />
          <path
            d={arm}
            fill={`url(#${uid}-shade${side < 0 ? '-flip' : ''})`}
            stroke={line}
            strokeWidth={0.3}
            strokeOpacity={0.35}
          />
        </g>
      ))}
      {upper && upperDrawing && <Sleeves uid={uid} name="upper" garment={upper} drawing={upperDrawing} />}
      {outer && outerDrawing && (
        <>
          <Trunk uid={uid} name="outer" garment={outer} drawing={outerDrawing} />
          <Sleeves uid={uid} name="outer" garment={outer} drawing={outerDrawing} />
        </>
      )}
      <ellipse cx={0} cy={body.head.cy} rx={body.head.rx} ry={body.head.ry} fill={skin} />
      <ellipse cx={0} cy={body.head.cy} rx={body.head.rx} ry={body.head.ry} fill={`url(#${uid}-shade)`} />
      <path
        d={`M${-body.half.neck * 0.8} ${body.y.chin + 1.2}Q0 ${body.y.chin + 4} ${body.half.neck * 0.8} ${body.y.chin + 1.2}`}
        stroke={line}
        strokeWidth={0.5}
        strokeOpacity={0.4}
        fill="none"
      />
    </g>
  );
}
