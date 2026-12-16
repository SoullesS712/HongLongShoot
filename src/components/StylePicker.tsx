import { useMemo, useRef, useState } from 'react';
import { garmentsOf, GROUPS, STYLES, type GroupId, type Style } from '../catalog';
import { colorName } from '../color';
import { FIGURES, slotOf } from '../data';
import { INNER_TEE } from '../outfit';
import { newId } from '../store';
import type { Figure, Garment, Pattern, Profile, Wearing } from '../types';
import { ColorFields } from './ColorFields';
import { Choice } from './Controls';
import { GarmentThumb } from './GarmentThumb';
import { Mini } from './Stage';

type Who = Figure | 'all';

interface Paint {
  color?: string;
  accent?: string;
  pattern?: Pattern;
}

/** The garments of a style, named after their colour. Ids only have to be unique once they are saved. */
const makeFrom = (style: Style, paint: Paint): Garment[] =>
  garmentsOf(style, { ...paint, color: paint.color ?? style.color }).map((garment, index) => ({
    ...garment,
    name: `${garment.name}สี${colorName(garment.color)}`,
    id: `${style.id}-${index}`,
  }));

/** Shown over a plain top where the style itself has none. */
const wear = (garments: Garment[]): Wearing => {
  const worn: Wearing = Object.fromEntries(garments.map((garment) => [slotOf(garment), garment]));
  return worn.top || worn.dress ? worn : { ...worn, top: INNER_TEE };
};

function StyleThumb({ style, profile }: { style: Style; profile: Profile }) {
  const garments = useMemo(() => makeFrom(style, {}), [style]);
  if (garments.length === 1) return <GarmentThumb garment={garments[0]} />;
  return (
    <div className="thumb-art">
      <Mini profile={profile} wearing={wear(garments)} button="closed" tuck={false} label="" />
    </div>
  );
}

interface StylePickerProps {
  profile: Profile;
  onAdd: (garments: Garment[]) => void;
  onTry: (garments: Garment[]) => void;
}

/** Garments without a photo: pick a style, then any colour and pattern. */
export function StylePicker({ profile, onAdd, onTry }: StylePickerProps) {
  const [who, setWho] = useState<Who>(profile.figure);
  const [group, setGroup] = useState<GroupId>('tee');
  const [chosen, setChosen] = useState<Style>();
  const [paint, setPaint] = useState<Paint>({});
  const [added, setAdded] = useState('');
  const view = useRef<HTMLDivElement>(null);

  const offered = STYLES.filter((style) => who === 'all' || style.who.includes(who));
  const groups = GROUPS.map((item) => ({
    ...item,
    count: offered.filter((style) => style.group === item.id).length,
  })).filter(({ count }) => count > 0);
  const open = groups.some(({ id }) => id === group) ? group : groups[0].id;
  const garments = chosen && makeFrom(chosen, paint);

  const choose = (style: Style) => {
    setChosen(style);
    setPaint({});
    setAdded('');
    requestAnimationFrame(() => view.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
  };
  const save = (): Garment[] => {
    const own = (garments ?? []).map((garment) => ({ ...garment, id: `u-${newId()}` }));
    onAdd(own);
    return own;
  };

  return (
    <section className="rack" aria-labelledby="styles-title">
      <header className="page-head">
        <h2 id="styles-title">
          เลือกแบบเอง <small>{offered.length} แบบ</small>
        </h2>
        <p>ไม่มีรูปก็ได้ เลือกแบบที่ใกล้กับของจริง แล้วเลือกสีกับลายเอง</p>
      </header>
      <Choice<Who>
        label="แบบสำหรับ"
        options={[...FIGURES, { id: 'all', name: 'ทั้งหมด' }]}
        value={who}
        onChange={setWho}
      />
      <Choice<GroupId>
        label="หมวด"
        options={groups.map(({ id, name, count }) => ({ id, name: `${name} ${count}` }))}
        value={open}
        onChange={setGroup}
      />

      <div ref={view} className="styles-view">
        {chosen && garments && (
          <div className="editor">
            <div className="editor-view">
              <Mini profile={profile} wearing={wear(garments)} button="closed" tuck={false} />
            </div>
            <div className="editor-form">
              <h3>{chosen.name}</h3>
              <ColorFields
                color={garments[0].color}
                accent={garments[0].accent}
                pattern={garments[0].pattern}
                onChange={(part) => {
                  setPaint((current) => ({ ...current, ...part }));
                  setAdded('');
                }}
              />
              <div className="actions">
                <button
                  type="button"
                  className="button"
                  onClick={() => {
                    save();
                    setAdded(`เพิ่ม${garments.map(({ name }) => name).join(' กับ ')}แล้ว`);
                  }}
                >
                  เพิ่มเข้าตู้
                </button>
                <button type="button" className="button quiet" onClick={() => onTry(save())}>
                  เพิ่มและลองบนหุ่น
                </button>
                <button type="button" className="button quiet" onClick={() => setChosen(undefined)}>
                  ปิด
                </button>
              </div>
              <p className="hint" aria-live="polite">
                {added}
              </p>
            </div>
          </div>
        )}
      </div>

      <ul className="garments">
        {offered
          .filter((style) => style.group === open)
          .map((style) => (
            <li key={style.id}>
              <button
                type="button"
                className="garment"
                aria-pressed={style.id === chosen?.id}
                onClick={() => choose(style)}
              >
                <StyleThumb style={style} profile={profile} />
                <span>{style.name}</span>
              </button>
            </li>
          ))}
      </ul>
    </section>
  );
}
