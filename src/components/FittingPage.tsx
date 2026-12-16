import { lazy, Suspense, useCallback, useEffect, useMemo, useState, type ComponentType } from 'react';
import { SLOT_NAMES, slotOf } from '../data';
import {
  buttonAdvice,
  buttonPiece,
  colorIdeas,
  judge,
  matchSets,
  shapeTips,
  wearingOf,
  type Context,
  type Verdict,
} from '../match';
import { useSaved } from '../store';
import type { ButtonState, Garment, LightId, Look, SceneId, Slot } from '../types';
import { Choice, PlacePicker } from './Controls';
import { GarmentThumb } from './GarmentThumb';
import { Mini, Stage } from './Stage';
import type { Stage3DProps } from './Stage3D';

interface FittingPageProps {
  context: Context;
  look: Look;
  /** Garments offered for choosing. */
  closet: Garment[];
  /** Every known garment, so a look keeps its pieces even when samples are hidden. */
  all: Garment[];
  pinnedCount: number;
  isPinned: boolean;
  onLook: (look: Look) => void;
  onPin: () => void;
  onScene: (scene: SceneId) => void;
  onLight: (light: LightId) => void;
  onCompare: () => void;
}

export const MAX_PINNED = 4;

/** Stands in for the 3D stage when its code could not be fetched, for example on a lost connection. */
function Missing({ onFail }: { onFail: () => void }) {
  useEffect(onFail, [onFail]);
  return null;
}

/** three.js is large, so the page shows the 2D figure first and fetches this afterwards. */
const Stage3D = lazy<ComponentType<Stage3DProps>>(() => import('./Stage3D').catch(() => ({ default: Missing })));

type Dimension = '2d' | '3d';

const SLOT_KEY = { top: 'topId', bottom: 'bottomId', outer: 'outerId', dress: 'dressId' } as const;
const BUTTON_OPTIONS: { id: ButtonState; name: string }[] = [
  { id: 'closed', name: 'กลัดหมด' },
  { id: 'relaxed', name: 'ปลดเม็ดบน' },
  { id: 'open', name: 'ไม่กลัด' },
];

/** Puts a garment on and takes off whatever it cannot be worn with. */
export function putOn(look: Look, garment: Garment): Look {
  const slot = slotOf(garment);
  const next: Look = { ...look, [SLOT_KEY[slot]]: garment.id };
  if (slot === 'dress') return { ...next, topId: undefined, bottomId: undefined, tint: undefined };
  if (slot === 'top') return { ...next, dressId: undefined, tint: undefined };
  if (slot === 'bottom') return { ...next, dressId: undefined };
  return next;
}

function ScoreCard({ verdict }: { verdict: Verdict }) {
  return (
    <section className="score" aria-label="คะแนนชุด">
      <p className="score-total">
        <strong>{verdict.total}</strong>
        <span>จาก 100</span>
      </p>
      <dl>
        {verdict.parts.map((part) => (
          <div key={part.part} className={part.score < 60 ? 'is-low' : undefined}>
            <dt>
              {part.label} <b>{part.score}</b>
            </dt>
            <dd>
              <i style={{ transform: `scaleX(${part.score / 100})` }} />
              {part.note}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

interface PickerProps {
  look: Look;
  closet: Garment[];
  wearingIds: string[];
  onLook: (look: Look) => void;
}

function Picker({ look, closet, wearingIds, onLook }: PickerProps) {
  const [slot, setSlot] = useState<Slot>(look.dressId ? 'dress' : 'top');
  const list = closet.filter((garment) => slotOf(garment) === slot);
  const slots = (Object.keys(SLOT_NAMES) as Slot[]).map((id) => ({ id, name: SLOT_NAMES[id] }));
  return (
    <section className="block">
      <h2>เปลี่ยนชิ้น</h2>
      <Choice label="ช่วงที่จะเปลี่ยน" options={slots} value={slot} onChange={setSlot} />
      {list.length === 0 ? (
        <p className="empty">ยังไม่มี{SLOT_NAMES[slot]}ในตู้ เพิ่มรูปได้ที่หน้าตู้เสื้อผ้า</p>
      ) : (
        <ul className="garments compact">
          {list.map((garment) => {
            const worn = wearingIds.includes(garment.id);
            return (
              <li key={garment.id}>
                <button
                  type="button"
                  className="garment"
                  aria-pressed={worn}
                  onClick={() => onLook(worn ? { ...look, [SLOT_KEY[slot]]: undefined } : putOn(look, garment))}
                >
                  <GarmentThumb garment={garment} />
                  <span>{garment.name}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

export function FittingPage(props: FittingPageProps) {
  const { context, look, closet, all, pinnedCount, isPinned, onLook, onPin, onScene, onLight, onCompare } = props;
  const { profile, scene, light } = context;
  const wearing = wearingOf(look, all);
  const verdict = judge(wearing, context);
  const buttons = buttonAdvice(wearing, context);
  const hasButtons = buttonPiece(wearing) !== undefined;
  const tips = shapeTips(wearing, look, context);
  const ideas = colorIdeas(wearing, context);
  const sets = useMemo(() => matchSets(closet, { profile, scene, light }), [closet, profile, scene, light]);
  const wearingIds = [look.topId, look.bottomId, look.outerId, look.dressId].filter((id) => id !== undefined);
  const full = pinnedCount >= MAX_PINNED && !isPinned;
  const [dimension, setDimension] = useSaved<Dimension>('figure', '3d');
  const [failed, setFailed] = useState(false);
  const [drawn, setDrawn] = useState(false);
  const solid = dimension === '3d' && !failed;
  const fail = useCallback(() => setFailed(true), []);
  const ready = useCallback(() => setDrawn(true), []);
  const worn = { profile, wearing, button: look.button, tuck: look.tuck, light };
  const isWorn = (set: Look) => !look.tint && Object.values(SLOT_KEY).every((key) => look[key] === set[key]);

  return (
    <main className="fitting">
      <div className="stage">
        <div className="stage-frame">
          <Stage {...worn} scene={scene} empty={solid && drawn} />
          {solid && (
            <Suspense fallback={null}>
              <Stage3D {...worn} onReady={ready} onFail={fail} />
            </Suspense>
          )}
          <div className="dimension" role="group" aria-label="แบบหุ่น">
            {(['2d', '3d'] as const).map((id) => (
              <button
                key={id}
                type="button"
                aria-pressed={(solid ? '3d' : '2d') === id}
                onClick={() => {
                  if (id === dimension) return;
                  setDrawn(false);
                  setDimension(id);
                }}
              >
                {id.toUpperCase()}
              </button>
            ))}
          </div>
          {failed && dimension === '3d' && (
            <p className="stage-note">แสดงแบบ 3D ไม่ได้ จึงใช้แบบ 2D แทน รีเฟรชหน้านี้เพื่อลองใหม่</p>
          )}
        </div>
        <PlacePicker scene={scene.id} light={light.id} onScene={onScene} onLight={onLight} />
      </div>

      <div className="panel">
        <h1 className="sr-only">ลองชุด</h1>
        {verdict ? <ScoreCard verdict={verdict} /> : <p className="empty">เลือกเสื้อหรือเดรสสักชิ้นเพื่อดูคะแนน</p>}

        <div className="actions">
          <button type="button" className="button" disabled={isPinned || full || !verdict} onClick={onPin}>
            {isPinned ? 'อยู่ในหน้าเทียบแล้ว' : 'เก็บไว้เทียบ'}
          </button>
          {pinnedCount > 0 && (
            <button type="button" className="button quiet" onClick={onCompare}>
              เทียบ {pinnedCount} ชุด
            </button>
          )}
        </div>
        {full && <p className="hint">เทียบได้สูงสุด {MAX_PINNED} ชุด เอาชุดเดิมออกก่อนเพื่อเพิ่มชุดนี้</p>}

        <section className="block">
          <h2>เซ็ตที่แนะนำในฉากนี้</h2>
          {closet.some((garment) => !garment.sample) && <p className="hint">ชุดที่มีเสื้อผ้าของคุณอยู่ก่อน</p>}
          {sets.length === 0 ? (
            <p className="empty">ต้องมีเสื้อกับท่อนล่าง หรือเดรสอย่างน้อย 1 ชิ้น จึงจะจัดเซ็ตให้ได้</p>
          ) : (
            <ul className="sets">
              {sets.map((set) => (
                <li key={[set.look.topId, set.look.bottomId, set.look.dressId, set.look.outerId].join()}>
                  <button
                    type="button"
                    className="set"
                    aria-pressed={isWorn(set.look)}
                    onClick={() => onLook(set.look)}
                  >
                    <Mini
                      profile={profile}
                      wearing={wearingOf(set.look, all)}
                      button={set.look.button}
                      tuck={set.look.tuck}
                    />
                    <span>{set.total}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        {verdict && (
          <section className="block advice">
            <h2>คำแนะนำ</h2>
            <div className="advice-item">
              <h3>สีที่น่าลอง</h3>
              <ul className="ideas">
                {ideas.map((idea) => (
                  <li key={idea.hex}>
                    <button
                      type="button"
                      className="idea"
                      aria-pressed={look.tint === idea.hex}
                      onClick={() => onLook({ ...look, tint: look.tint === idea.hex ? undefined : idea.hex })}
                    >
                      <i style={{ background: idea.hex }} />
                      {idea.name} <b>{idea.total}</b>
                    </button>
                  </li>
                ))}
              </ul>
              {look.tint && (
                <p className="hint">
                  กำลังจำลองสีบนชิ้นหลัก{' '}
                  <button type="button" className="link" onClick={() => onLook({ ...look, tint: undefined })}>
                    กลับเป็นสีจริง
                  </button>
                </p>
              )}
            </div>

            <div className="advice-item">
              <h3>กระดุม</h3>
              {hasButtons && buttons ? (
                <>
                  <p>
                    <b>{buttons.title}</b> ({buttons.garment}) {buttons.why}
                  </p>
                  <Choice
                    label="การกลัดกระดุม"
                    options={BUTTON_OPTIONS}
                    value={look.button}
                    onChange={(button) => onLook({ ...look, button })}
                  />
                  {look.button !== buttons.state && (
                    <button type="button" className="link" onClick={() => onLook({ ...look, button: buttons.state })}>
                      ทำตามคำแนะนำ
                    </button>
                  )}
                </>
              ) : (
                <p>ชุดนี้ไม่มีกระดุมหน้า</p>
              )}
            </div>

            <div className="advice-item">
              <h3>ทรง</h3>
              {tips.map((tip) => (
                <p key={tip.title}>
                  <b>{tip.title}</b> {tip.why}{' '}
                  {tip.apply && (
                    <button type="button" className="link" onClick={() => onLook({ ...look, ...tip.apply })}>
                      ลองดู
                    </button>
                  )}
                </p>
              ))}
              {wearing.top && wearing.bottom && (
                <label className="switch">
                  <input
                    type="checkbox"
                    checked={look.tuck}
                    disabled={look.button === 'open' && !wearing.outer && hasButtons}
                    onChange={(event) => onLook({ ...look, tuck: event.target.checked })}
                  />
                  <span>ใส่เสื้อไว้ในขอบเอว</span>
                </label>
              )}
            </div>
          </section>
        )}

        <Picker look={look} closet={closet} wearingIds={wearingIds} onLook={onLook} />
      </div>
    </main>
  );
}
