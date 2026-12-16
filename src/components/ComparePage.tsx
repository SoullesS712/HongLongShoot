import { judge, wearingOf, type Context, type PartScore } from '../match';
import type { Garment, LightId, PinnedLook, SceneId, Wearing } from '../types';
import { PlacePicker } from './Controls';
import { Stage } from './Stage';

interface ComparePageProps {
  context: Context;
  pinned: PinnedLook[];
  all: Garment[];
  chosen?: string;
  onChoose: (id: string | undefined) => void;
  onWear: (look: PinnedLook) => void;
  onRemove: (id: string) => void;
  onScene: (scene: SceneId) => void;
  onLight: (light: LightId) => void;
  onBack: () => void;
}

const nameOf = (wearing: Wearing) =>
  [wearing.outer, wearing.dress, wearing.top, wearing.bottom]
    .filter((garment) => garment !== undefined)
    .map((garment) => garment.name)
    .join(' + ');

const best = (parts: PartScore[]) => parts.reduce((found, part) => (part.score > found.score ? part : found));
const worst = (parts: PartScore[]) => parts.reduce((found, part) => (part.score < found.score ? part : found));

export function ComparePage(props: ComparePageProps) {
  const { context, pinned, all, chosen, onChoose, onWear, onRemove, onScene, onLight, onBack } = props;
  const { profile, scene, light } = context;
  const entries = pinned.flatMap((look) => {
    const wearing = wearingOf(look, all);
    const verdict = judge(wearing, context);
    return verdict ? [{ look, wearing, verdict }] : [];
  });

  if (entries.length === 0) {
    return (
      <main className="page">
        <header className="page-head">
          <h1>เทียบชุด</h1>
          <p>เก็บชุดจากหน้าลองชุดได้สูงสุด 4 ชุด แล้วดูข้างกันในฉากและแสงเดียวกัน</p>
        </header>
        <button type="button" className="button" onClick={onBack}>
          ไปเลือกชุด
        </button>
      </main>
    );
  }

  const top = Math.max(...entries.map((entry) => entry.verdict.total));
  const leaders = entries.filter((entry) => entry.verdict.total === top);

  return (
    <main className="page wide">
      <header className="page-head">
        <h1>เทียบชุด</h1>
        {entries.length > 1 && (
          <p aria-live="polite">
            {leaders.length === 1
              ? `ฉาก${scene.name} ${light.name}: ชุดที่ ${entries.indexOf(leaders[0]) + 1} นำอยู่ ${best(leaders[0].verdict.parts).note}`
              : `ฉาก${scene.name} ${light.name}: ${leaders.length} ชุดคะแนนเท่ากัน ลองเปลี่ยนฉากหรือแสงดู`}
          </p>
        )}
      </header>
      <PlacePicker scene={scene.id} light={light.id} onScene={onScene} onLight={onLight} />
      <ol className={`versus count-${entries.length}`}>
        {entries.map(({ look, wearing, verdict }, index) => {
          const weak = worst(verdict.parts);
          const strong = best(verdict.parts);
          const picked = chosen === look.id;
          return (
            <li key={look.id} className={picked ? 'is-chosen' : undefined}>
              <div className="versus-frame">
                <Stage
                  profile={profile}
                  wearing={wearing}
                  button={look.button}
                  tuck={look.tuck}
                  scene={scene}
                  light={light}
                />
              </div>
              <p className="versus-score">
                <strong>{verdict.total}</strong>
                {entries.length > 1 && verdict.total === top && <span>คะแนนสูงสุด</span>}
              </p>
              <h2>
                {index + 1}. {nameOf(wearing)}
              </h2>
              <p>{strong.note}</p>
              {weak.part !== strong.part && weak.score < 75 && <p className="weak">{weak.note}</p>}
              <div className="actions">
                <button
                  type="button"
                  className="button"
                  aria-pressed={picked}
                  onClick={() => onChoose(picked ? undefined : look.id)}
                >
                  {picked ? 'เลือกแล้ว' : 'เลือกชุดนี้'}
                </button>
                <button type="button" className="button quiet" onClick={() => onWear(look)}>
                  ปรับต่อ
                </button>
                <button type="button" className="button quiet" onClick={() => onRemove(look.id)}>
                  เอาออก
                </button>
              </div>
            </li>
          );
        })}
      </ol>
    </main>
  );
}
