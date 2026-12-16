import { useRef, useState } from 'react';
import { colorName } from '../color';
import { FIT_NAMES, KINDS, LENGTH_NAMES, NECK_NAMES, SLEEVE_NAMES, SLOT_NAMES, slotOf } from '../data';
import { openFile, type ReadPhoto } from '../photo';
import { newId } from '../store';
import type { Fit, Garment, Kind, Length, Neck, Profile, Sleeve, Slot, Wearing } from '../types';
import { Choice } from './Controls';
import { GarmentThumb } from './GarmentThumb';
import { PhotoPicker } from './PhotoPicker';
import { Mini } from './Stage';

interface ClosetPageProps {
  profile: Profile;
  mine: Garment[];
  samples: Garment[];
  showSamples: boolean;
  problem: boolean;
  onShowSamples: (show: boolean) => void;
  onSave: (garment: Garment) => void;
  onRemove: (id: string) => void;
  onTry: (garment: Garment) => void;
}

const options = <T extends string>(names: Record<T, string>) =>
  (Object.entries(names) as [T, string][]).map(([id, name]) => ({ id, name }));

const SLEEVE_DEFAULT: Partial<Record<Kind, Sleeve>> = {
  shirt: 'long',
  knit: 'long',
  outer: 'long',
  tank: 'none',
  dress: 'none',
};
const UPPER: Slot[] = ['top', 'outer', 'dress'];
const CAN_BUTTON: Kind[] = ['shirt', 'outer', 'knit'];

/** What a garment of this kind usually looks like; the user corrects the rest. */
const usualFor = (kind: Kind) => ({
  kind,
  neck: undefined,
  sleeve: SLEEVE_DEFAULT[kind] ?? ('short' as const),
  buttons: kind === 'shirt' || kind === 'outer',
});

const wear = (garment: Garment): Wearing => ({ [slotOf(garment)]: garment });

function Editor({
  garment,
  profile,
  onSave,
  onRemove,
  onTry,
  onClose,
}: {
  garment: Garment;
  profile: Profile;
  onSave: (garment: Garment) => void;
  onRemove: (id: string) => void;
  onTry: (garment: Garment) => void;
  onClose: () => void;
}) {
  const change = (part: Partial<Garment>) => onSave({ ...garment, ...part });
  const setKind = (kind: Kind) => {
    const renamed = garment.name === autoName(garment) ? { name: autoName({ ...garment, kind }) } : {};
    change({ ...usualFor(kind), ...renamed });
  };
  const upper = UPPER.includes(slotOf(garment));
  return (
    <section className="editor" aria-label={`แก้ไข ${garment.name}`}>
      <div className="editor-view">
        <Mini profile={profile} wearing={wear(garment)} button="closed" tuck={false} />
      </div>
      <div className="editor-form">
        <label className="field">
          <span>ชื่อ</span>
          <input
            type="text"
            value={garment.name}
            maxLength={40}
            onChange={(event) => change({ name: event.target.value })}
          />
        </label>
        <Choice label="ประเภท" options={KINDS} value={garment.kind} onChange={setKind} />
        <label className="field field-color">
          <span>สีหลัก</span>
          <input type="color" value={garment.color} onChange={(event) => change({ color: event.target.value })} />
          <output>{colorName(garment.color)}</output>
        </label>
        <Choice label="ทรง" options={options<Fit>(FIT_NAMES)} value={garment.fit} onChange={(fit) => change({ fit })} />
        <Choice
          label="ความยาว"
          options={options<Length>(LENGTH_NAMES)}
          value={garment.length}
          onChange={(length) => change({ length })}
        />
        {upper && (
          <Choice
            label="แขน"
            options={options<Sleeve>(SLEEVE_NAMES)}
            value={garment.sleeve}
            onChange={(sleeve) => change({ sleeve })}
          />
        )}
        {upper && (
          <Choice
            label="คอเสื้อ"
            options={options<Neck | 'usual'>(NECK_NAMES)}
            value={garment.neck ?? 'usual'}
            onChange={(neck) =>
              change(
                neck === 'usual'
                  ? { neck: undefined, buttons: usualFor(garment.kind).buttons }
                  : { neck, buttons: false },
              )
            }
          />
        )}
        {CAN_BUTTON.includes(garment.kind) && !garment.neck && (
          <Choice
            label="กระดุมหน้า"
            options={[
              { id: 'yes', name: 'มี' },
              { id: 'no', name: 'ไม่มี' },
            ]}
            value={garment.buttons ? 'yes' : 'no'}
            onChange={(value) => change({ buttons: value === 'yes' })}
          />
        )}
        {garment.photo && (
          <Choice
            label="แสดงบนหุ่น"
            options={[
              { id: 'photo', name: 'ใช้รูปจริง' },
              { id: 'flat', name: 'สีอย่างเดียว' },
            ]}
            value={garment.flat ? 'flat' : 'photo'}
            onChange={(value) => change({ flat: value === 'flat' })}
          />
        )}
        <div className="actions">
          <button type="button" className="button" onClick={() => onTry(garment)}>
            ลองบนหุ่น
          </button>
          <button type="button" className="button quiet" onClick={onClose}>
            เสร็จแล้ว
          </button>
          <button
            type="button"
            className="button quiet danger"
            onClick={() => {
              onRemove(garment.id);
              onClose();
            }}
          >
            ลบชิ้นนี้
          </button>
        </div>
      </div>
    </section>
  );
}

const autoName = (garment: Pick<Garment, 'kind' | 'color'>) =>
  `${KINDS.find((kind) => kind.id === garment.kind)?.name ?? 'เสื้อ'}สี${colorName(garment.color)}`;

export function ClosetPage(props: ClosetPageProps) {
  const { profile, mine, samples, showSamples, problem, onShowSamples, onSave, onRemove, onTry } = props;
  const [editing, setEditing] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string[]>([]);
  /** Pictures waiting for the user to point at the garments in them. */
  const [pictures, setPictures] = useState<{ id: string; canvas: HTMLCanvasElement }[]>([]);
  const [taken, setTaken] = useState<string[]>([]);
  const input = useRef<HTMLInputElement>(null);
  const current = mine.find((garment) => garment.id === editing);

  const addFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true);
    setFailed([]);
    for (const file of Array.from(files)) {
      try {
        const canvas = await openFile(file);
        setPictures((list) => [...list, { id: newId(), canvas }]);
      } catch {
        setFailed((list) => [...list, file.name]);
      }
    }
    setBusy(false);
    if (input.current) input.current.value = '';
  };

  const use = (read: ReadPhoto, kind: Kind) => {
    const id = `u-${newId()}`;
    onSave({
      id,
      name: autoName({ kind, color: read.color }),
      color: read.color,
      accent: read.accent,
      pattern: 'plain',
      fit: 'regular',
      length: 'regular',
      photo: read.photo,
      ...usualFor(kind),
    });
    setTaken((list) => [...list, id]);
  };
  const nextPicture = () => {
    setPictures((list) => list.slice(1));
    setEditing(taken[taken.length - 1]);
    setTaken([]);
  };

  return (
    <main className="page">
      <header className="page-head">
        <h1>ตู้เสื้อผ้า</h1>
        <p>ส่งรูปเสื้อผ้าที่วางอยู่หรือมีคนใส่อยู่ก็ได้ แล้วแตะเลือกทีละชิ้น รูปที่เห็นด้านหน้าตรงๆ จะออกมาสวยที่สุด รูปจะเก็บไว้ในเครื่องนี้เท่านั้น</p>
      </header>

      <div className="intake">
        <div
          className="drop"
          onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => {
            event.preventDefault();
            void addFiles(event.dataTransfer.files);
          }}
        >
          <input
            ref={input}
            id="photos"
            type="file"
            accept="image/*"
            multiple
            disabled={busy}
            onChange={(event) => void addFiles(event.target.files)}
          />
          <label htmlFor="photos" className="button">
            {busy ? 'กำลังเปิดรูป…' : 'เพิ่มรูปเสื้อผ้า'}
          </label>
          <span>หรือลากรูปมาวางตรงนี้</span>
        </div>
        <div aria-live="polite">
          {failed.length > 0 && (
            <p className="notice">เปิดรูปนี้ไม่ได้: {failed.join(', ')} ลองบันทึกเป็น JPG หรือ PNG แล้วส่งใหม่</p>
          )}
          {problem && <p className="notice">เบราว์เซอร์นี้เก็บรูปไม่ได้ ใช้งานต่อได้ แต่เสื้อผ้าจะหายเมื่อปิดหน้าเว็บ</p>}
        </div>
      </div>

      {pictures.length > 0 && (
        <PhotoPicker
          key={pictures[0].id}
          picture={pictures[0].canvas}
          taken={taken.length}
          onUse={use}
          onDone={nextPicture}
        />
      )}

      {current && pictures.length === 0 && (
        <Editor
          key={current.id}
          garment={current}
          profile={profile}
          onSave={onSave}
          onRemove={onRemove}
          onTry={onTry}
          onClose={() => setEditing(undefined)}
        />
      )}

      <section className="rack">
        <h2>ของฉัน {mine.length > 0 && <small>{mine.length} ชิ้น</small>}</h2>
        {mine.length === 0 ? (
          <p className="empty">ยังไม่มีเสื้อผ้าของคุณ เพิ่มรูปแรกได้เลย ระหว่างนี้ลองกับเสื้อผ้าตัวอย่างด้านล่างก่อนก็ได้</p>
        ) : (
          <ul className="garments">
            {mine.map((garment) => (
              <li key={garment.id}>
                <button
                  type="button"
                  className="garment"
                  aria-pressed={garment.id === editing}
                  onClick={() => setEditing(garment.id)}
                >
                  <GarmentThumb garment={garment} />
                  <span>{garment.name}</span>
                  <small>{SLOT_NAMES[slotOf(garment)]}</small>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rack">
        <div className="rack-head">
          <h2>เสื้อผ้าตัวอย่าง</h2>
          <label className="switch">
            <input type="checkbox" checked={showSamples} onChange={(event) => onShowSamples(event.target.checked)} />
            <span>ใช้จัดเซ็ตด้วย</span>
          </label>
        </div>
        {showSamples && (
          <ul className="garments">
            {samples.map((garment) => (
              <li key={garment.id}>
                <button type="button" className="garment" onClick={() => onTry(garment)}>
                  <GarmentThumb garment={garment} />
                  <span>{garment.name}</span>
                  <small>{SLOT_NAMES[slotOf(garment)]}</small>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
