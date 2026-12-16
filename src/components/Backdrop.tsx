import type { SceneId } from '../types';

/** Scenes are drawn around the figure: x -200..200, ground at y 0, top of the picture at y -230. */
export const VIEW = { x: -200, y: -230, width: 400, height: 265 };

const range = (count: number) => Array.from({ length: count }, (_, index) => index);
/** Repeatable pseudo-random value in 0..1, so a scene never jumps between renders. */
const noise = (seed: number) => {
  const value = Math.sin(seed * 127.1 + 11.7) * 43758.5453;
  return value - Math.floor(value);
};

function Studio() {
  return (
    <>
      <rect {...VIEW} fill="#dfe1e2" />
      <path d="M-200 -22Q0 -12 200 -22V35H-200Z" fill="#d1d4d5" />
    </>
  );
}

function Forest() {
  const tree = (seed: number, x: number, width: number, colour: string) => (
    <path
      key={seed}
      d={`M${x - width} -8Q${x - width * 0.6} -90 ${x - width * 0.7} -230H${x + width * 0.7}Q${x + width * 0.5} -90 ${x + width * 1.2} -8Z`}
      fill={colour}
    />
  );
  return (
    <>
      <rect x={-200} y={-230} width={400} height={225} fill="#a9bd93" opacity={0.75} />
      {range(16).map((i) => tree(i, -195 + i * 26 + noise(i) * 12, 2 + noise(i + 40) * 2, '#7f9a72'))}
      {range(13).map((i) => (
        <circle key={i} cx={-200 + i * 34} cy={-196 + noise(i + 5) * 26} r={26 + noise(i + 9) * 14} fill="#5f8054" />
      ))}
      {[-168, -118, -62, 74, 121, 176].map((x, i) => tree(i + 60, x, 5 + noise(i + 70) * 3.5, '#4b5a41'))}
      {range(9).map((i) => (
        <circle key={i} cx={-205 + i * 52} cy={-212 + noise(i + 20) * 14} r={30 + noise(i + 30) * 12} fill="#3f6040" />
      ))}
      <path d="M-200 -30Q-110 -44 -30 -32T200 -36V35H-200Z" fill="#6c8156" />
      <path d="M-46 35Q-20 4 -14 -32H10Q22 4 52 35Z" fill="#b39d78" />
      {range(26).map((i) => {
        const x = i % 2 ? 62 + noise(i) * 136 : -198 + noise(i) * 136;
        const y = -18 + noise(i + 3) * 46;
        return (
          <path
            key={i}
            d={`M${x} ${y}q-5 -10 -11 -12M${x} ${y}q0 -12 1 -17M${x} ${y}q5 -10 11 -12`}
            stroke="#3f6040"
            strokeWidth={2}
            fill="none"
          />
        );
      })}
    </>
  );
}

function building(x: number, width: number, height: number, wall: string, pane: string, seed: number) {
  const columns = Math.max(2, Math.round(width / 20));
  const rows = Math.floor((height - 40) / 26);
  const step = width / columns;
  return (
    <g key={seed}>
      <rect x={x} y={-24 - height} width={width} height={height} fill={wall} />
      <rect x={x - 1.5} y={-26 - height} width={width + 3} height={5} fill="#ffffff" opacity={0.28} />
      {range(rows * columns).map((i) => (
        <rect
          key={i}
          x={x + (i % columns) * step + step * 0.22}
          y={-12 - height + Math.floor(i / columns) * 26}
          width={step * 0.56}
          height={15}
          fill={pane}
          className={noise(seed * 31 + i) > 0.45 ? 'lit-window' : undefined}
        />
      ))}
      <rect x={x + 4} y={-54} width={width - 8} height={30} fill="#59605f" />
      <rect x={x + 2} y={-60} width={width - 4} height={7} fill={seed % 2 ? '#8e5a48' : '#4d6770'} />
    </g>
  );
}

function Street() {
  return (
    <>
      {building(-204, 62, 150, '#b7aea3', '#7d8a90', 1)}
      {building(-142, 52, 124, '#a39d97', '#74828a', 2)}
      {building(-90, 46, 168, '#c3bcb1', '#8a979c', 3)}
      {building(50, 44, 138, '#a9a7a3', '#78868d', 4)}
      {building(94, 58, 172, '#c0b3a4', '#808d93', 5)}
      {building(152, 56, 128, '#9c9a98', '#73818a', 6)}
      <path d="M-44 -24V-96H4V-24Z" fill="#b9bfc2" />
      <path d="M4 -24V-120H50V-24Z" fill="#afb5b8" />
      <rect x={-200} y={-24} width={400} height={59} fill="#9b9d9d" />
      <path d="M-200 -24H200V-19H-200Z" fill="#c5c4bf" />
      {range(8).map((i) => (
        <path key={i} d={`M${-150 + i * 40} 12h22l${(i - 3.5) * 3} 16h-26Z`} fill="#e3e2dd" opacity={0.85} />
      ))}
      <path d="M-74 -22V-126Q-74 -134 -62 -134" stroke="#3c4244" strokeWidth={2.6} fill="none" />
      <path d="M-66 -134h10l2 7h-14Z" fill="#3c4244" />
    </>
  );
}

function Cafe() {
  return (
    <>
      <rect x={-200} y={-230} width={400} height={207} fill="#e9dfcf" />
      <rect x={-200} y={-166} width={400} height={4} fill="#cdbfa8" />
      <rect x={-164} y={-132} width={108} height={96} fill="#6b4a35" />
      <rect x={-158} y={-126} width={96} height={84} fill="#8f7058" className="lit-window" />
      {[-104, -78].map((y) => (
        <g key={y}>
          <rect x={-158} y={y} width={96} height={2.4} fill="#54392a" />
          {range(8).map((i) => (
            <rect
              key={i}
              x={-152 + i * 11.5}
              y={y - 6 - noise(i + y) * 7}
              width={6}
              height={6 + noise(i + y) * 7}
              fill={i % 3 ? '#d9c7ab' : '#7c8c74'}
            />
          ))}
        </g>
      ))}
      <rect x={70} y={-134} width={50} height={111} fill="#4f6256" />
      <rect x={77} y={-126} width={36} height={62} fill="#93a498" className="lit-window" />
      <circle cx={112} cy={-74} r={2} fill="#dcc48c" />
      {range(12).map((i) => (
        <path key={i} d={`M${-172 + i * 10.4} -150h10.4v18q-5.2 6 -10.4 0Z`} fill={i % 2 ? '#f4eee2' : '#9c5a41'} />
      ))}
      <rect x={134} y={-120} width={44} height={56} fill="#3d4340" />
      {range(4).map((i) => (
        <rect key={i} x={141} y={-110 + i * 11} width={18 + noise(i) * 12} height={2.4} fill="#cfcabd" />
      ))}
      <rect x={-200} y={-23} width={400} height={58} fill="#bfae96" />
      {range(5).map((i) => (
        <path key={i} d={`M-200 ${-12 + i * 11}H200`} stroke="#a89881" strokeWidth={0.8} />
      ))}
      <path d="M-132 -48h52v4h-52ZM-108 -44v46M-122 4h28" stroke="#4a3527" strokeWidth={3} fill="#4a3527" />
      <path d="M-114 -56h9v8h-9Z" fill="#f7f3ea" />
      <path
        d="M148 6q-4 -30 4 -52M152 -20q16 -18 26 -18M151 -24q-18 -14 -24 -30M153 -40q4 -20 18 -30"
        stroke="#5c7a57"
        strokeWidth={5}
        strokeLinecap="round"
        fill="none"
      />
      <path d="M138 2h26l-4 24h-18Z" fill="#a8694d" />
    </>
  );
}

function Sea() {
  return (
    <>
      <path d="M70 -78Q96 -100 128 -94T200 -80V-74H70Z" fill="#7f9c96" />
      <rect x={-200} y={-78} width={400} height={64} fill="#5ba5b7" />
      <rect x={-200} y={-78} width={400} height={18} fill="#3f8aa3" />
      {range(22).map((i) => (
        <rect
          key={i}
          x={-196 + noise(i) * 380}
          y={-72 + noise(i + 8) * 44}
          width={10 + noise(i + 3) * 24}
          height={1.1}
          fill="#d8eef0"
          opacity={0.6}
        />
      ))}
      <path d="M-200 -24Q-130 -32 -60 -22T70 -24T200 -20V35H-200Z" fill="#f3f7f5" />
      <path d="M-200 -18Q-130 -26 -60 -16T70 -18T200 -14V35H-200Z" fill="#cdb98f" />
      <path d="M-200 -10Q-130 -18 -60 -8T70 -10T200 -6V35H-200Z" fill="#e7d6b2" />
      {range(40).map((i) => (
        <circle key={i} cx={-196 + noise(i + 90) * 392} cy={4 + noise(i + 60) * 30} r={0.8} fill="#c3ae84" />
      ))}
      <path
        d="M-200 -190Q-150 -200 -116 -168Q-156 -184 -200 -172ZM-200 -204Q-146 -226 -96 -204Q-150 -206 -200 -188ZM-200 -184Q-166 -172 -150 -132Q-176 -166 -200 -168Z"
        fill="#5c7f5b"
      />
    </>
  );
}

function Mountain() {
  return (
    <>
      <path
        d="M-200 -96L-150 -134L-112 -110L-54 -178L-18 -138L20 -160L70 -112L112 -146L160 -108L200 -128V35H-200Z"
        fill="#8da1b4"
      />
      <path
        d="M-54 -178L-76 -152L-62 -156L-52 -146L-40 -156L-30 -151ZM20 -160L4 -149L18 -146L28 -142L36 -145ZM112 -146L98 -134L110 -132L122 -137Z"
        fill="#f2f5f7"
      />
      <path d="M-200 -74L-140 -104L-84 -72L-20 -98L48 -66L118 -96L200 -62V35H-200Z" fill="#6f889a" />
      <path d="M-200 -46Q-120 -76 -40 -50T110 -54T200 -46V35H-200Z" fill="#71876a" />
      {range(26).map((i) => {
        const x = i % 2 ? 66 + noise(i + 2) * 130 : -198 + noise(i + 2) * 132;
        const y = -40 + noise(i + 12) * 12;
        const tall = 16 + noise(i + 22) * 14;
        return <path key={i} d={`M${x} ${y - tall}L${x + 6} ${y}H${x - 6}Z`} fill="#435b48" />;
      })}
      <path d="M-200 -28Q-90 -42 20 -28T200 -30V35H-200Z" fill="#94a56f" />
      {range(34).map((i) => (
        <circle
          key={i}
          cx={-196 + noise(i + 33) * 392}
          cy={-16 + noise(i + 71) * 48}
          r={1.2}
          fill={i % 3 ? '#f1ead0' : '#d7a64e'}
        />
      ))}
    </>
  );
}

const SCENE_ART: Record<SceneId, () => React.JSX.Element> = {
  studio: Studio,
  forest: Forest,
  street: Street,
  cafe: Cafe,
  sea: Sea,
  mountain: Mountain,
};

export function Backdrop({ scene }: { scene: SceneId }) {
  const Art = SCENE_ART[scene];
  return <Art />;
}
