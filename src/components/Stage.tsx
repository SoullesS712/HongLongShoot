import { useId, useMemo } from 'react';
import { buildBody } from '../body';
import { gradeMatrix } from '../color';
import type { Light, Scene } from '../data';
import { mainPiece } from '../match';
import type { ButtonState, Profile, Wearing } from '../types';
import { Backdrop, VIEW } from './Backdrop';
import { Figure } from './Figure';

interface LookProps {
  profile: Profile;
  wearing: Wearing;
  button: ButtonState;
  tuck: boolean;
}

/** useId gives characters that break url(#id) references. */
const useSvgId = () => `h${useId().replace(/[^a-zA-Z0-9]/g, '')}`;

export const describe = (wearing: Wearing) =>
  [wearing.outer, wearing.dress, wearing.top, wearing.bottom]
    .filter((garment) => garment !== undefined)
    .map((garment) => garment.name)
    .join(' กับ ') || 'ยังไม่ได้ใส่ชุด';

interface StageProps extends LookProps {
  scene: Scene;
  light: Light;
  /** Scene only: the 3D figure is drawn on top. */
  empty?: boolean;
}

export function Stage({ profile, wearing, button, tuck, scene, light, empty = false }: StageProps) {
  const uid = useSvgId();
  const body = useMemo(() => buildBody(profile), [profile]);
  const { shadow } = light;
  // Framed like a full-length portrait: a little air above the head, whatever the height.
  const frame = { top: -(profile.height + 18), height: profile.height + 42 };
  const studio = scene.id === 'studio';
  const night = light.id === 'night';
  const box = { x: VIEW.x, y: VIEW.y, width: VIEW.width, height: VIEW.height };

  return (
    <svg
      className={`stage-art${night ? ' is-night' : ''}`}
      viewBox={`${-frame.height * 0.8} ${frame.top} ${frame.height * 1.6} ${frame.height}`}
      preserveAspectRatio="xMidYMax slice"
      role="img"
      aria-hidden={empty}
      aria-label={`หุ่นใส่${describe(wearing)} ฉาก${scene.name} ${light.name}`}
    >
      <defs>
        <linearGradient id={`${uid}-sky`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={light.sky[0]} />
          <stop offset="0.72" stopColor={light.sky[1]} />
        </linearGradient>
        <filter id={`${uid}-scene`} {...box} filterUnits="userSpaceOnUse" colorInterpolationFilters="sRGB">
          <feGaussianBlur stdDeviation={studio ? 0 : 0.75} />
          <feColorMatrix values={gradeMatrix(light.scene)} />
        </filter>
        <filter id={`${uid}-subject`} {...box} filterUnits="userSpaceOnUse" colorInterpolationFilters="sRGB">
          <feColorMatrix values={gradeMatrix(light.subject)} />
        </filter>
        <radialGradient id={`${uid}-shadow`}>
          <stop offset="0" stopColor="#0a0c14" stopOpacity={shadow.strength} />
          <stop offset="0.55" stopColor="#0a0c14" stopOpacity={shadow.strength * 0.6} />
          <stop offset="1" stopColor="#0a0c14" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={`${uid}-glow`}>
          <stop offset="0" stopColor={light.glow} stopOpacity={night ? 0.5 : 0.62} />
          <stop offset="1" stopColor={light.glow} stopOpacity="0" />
        </radialGradient>
      </defs>

      {!studio && <rect {...box} fill={`url(#${uid}-sky)`} />}
      <g filter={`url(#${uid}-scene)`}>
        <Backdrop scene={scene.id} />
      </g>
      {/* Lit windows sit above the night grade, otherwise it would darken them too. */}
      {night && (
        <g className="only-lights">
          <Backdrop scene={scene.id} />
        </g>
      )}
      {light.from !== 0 && (
        <ellipse
          cx={light.from * (night ? 62 : 120)}
          cy={night ? -130 : -120}
          rx={night ? 100 : 170}
          ry={night ? 110 : 130}
          fill={`url(#${uid}-glow)`}
        />
      )}

      {!empty && (
        <>
          <ellipse
            cx={shadow.lean * 0.5}
            cy={0.5}
            rx={30 + Math.abs(shadow.lean) * 0.7}
            ry={shadow.length}
            fill={`url(#${uid}-shadow)`}
          />
          <ellipse cx={0} cy={0} rx={19} ry={2.6} fill="#0a0c14" opacity={0.22} />
          <g filter={`url(#${uid}-subject)`}>
            <Figure
              uid={uid}
              body={body}
              skin={profile.skin}
              wearing={wearing}
              button={button}
              tuck={tuck}
              light={light}
            />
          </g>
        </>
      )}
    </svg>
  );
}

/** Figure alone, for set thumbnails and the profile preview. */
export function Mini({ profile, wearing, button, tuck, label }: LookProps & { label?: string }) {
  const uid = useSvgId();
  const body = useMemo(() => buildBody(profile), [profile]);
  const main = mainPiece(wearing);
  return (
    <svg
      viewBox="-52 -209 104 214"
      className="mini-art"
      role="img"
      aria-label={label ?? `หุ่นใส่${main?.name ?? 'ชุดเปล่า'}`}
    >
      <ellipse cx={0} cy={0} rx={24} ry={3} fill="#0a0c14" opacity={0.12} />
      <Figure uid={uid} body={body} skin={profile.skin} wearing={wearing} button={button} tuck={tuck} />
    </svg>
  );
}
