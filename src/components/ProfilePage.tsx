import { useEffect, useState } from 'react';
import { clamp, estimate, LIMITS } from '../body';
import { FIGURES, SHAPES, SKINS, UNDERTONES } from '../data';
import type { ButtonState, Measurements, Profile, Wearing } from '../types';
import { Choice } from './Controls';
import { Mini } from './Stage';

interface ProfilePageProps {
  profile: Profile;
  wearing: Wearing;
  button: ButtonState;
  tuck: boolean;
  onChange: (profile: Profile) => void;
  onDone: () => void;
  onErase: () => void;
}

interface NumberFieldProps {
  label: string;
  unit: string;
  value?: number;
  placeholder?: number;
  limits: readonly [number, number];
  onCommit: (value: number | undefined) => void;
}

/** Keeps what is being typed separate from the saved value, so "1" on the way to "165" never reshapes the figure. */
function NumberField({ label, unit, value, placeholder, limits, onCommit }: NumberFieldProps) {
  const [text, setText] = useState(value?.toString() ?? '');
  useEffect(() => setText(value?.toString() ?? ''), [value]);
  const [min, max] = limits;

  const type = (next: string) => {
    setText(next);
    const number = Number(next);
    if (next !== '' && number >= min && number <= max) onCommit(number);
    if (next === '' && placeholder !== undefined) onCommit(undefined);
  };
  const leave = () => {
    if (text === '') {
      setText(value?.toString() ?? '');
      return;
    }
    const number = clamp(Number(text) || min, min, max);
    setText(number.toString());
    onCommit(number);
  };
  return (
    <label className="field number">
      <span>{label}</span>
      <input
        type="number"
        inputMode="decimal"
        min={min}
        max={max}
        value={text}
        placeholder={placeholder?.toString()}
        onChange={(event) => type(event.target.value)}
        onBlur={leave}
      />
      <em>{unit}</em>
    </label>
  );
}

const MEASURES: { id: keyof Measurements; name: string }[] = [
  { id: 'bust', name: 'รอบอก' },
  { id: 'waist', name: 'รอบเอว' },
  { id: 'hip', name: 'รอบสะโพก' },
];

export function ProfilePage({ profile, wearing, button, tuck, onChange, onDone, onErase }: ProfilePageProps) {
  const [confirming, setConfirming] = useState(false);
  const change = (part: Partial<Profile>) => onChange({ ...profile, ...part });
  const guess = estimate(profile);
  const undertone = UNDERTONES.find((item) => item.id === profile.undertone);

  const measure = (id: keyof Measurements, value: number | undefined) => {
    const custom = { ...profile.custom };
    if (value === undefined) delete custom[id];
    else custom[id] = value;
    change({ custom });
  };

  return (
    <main className="page me">
      <header className="page-head">
        <h1>หุ่นของฉัน</h1>
        <p>หุ่นเป็นภาพจำลองเพื่อดูสีและทรง ไม่ได้ยืนยันว่าไซซ์จะพอดีจริง</p>
      </header>
      <div className="me-view">
        <Mini profile={profile} wearing={wearing} button={button} tuck={tuck} label="หุ่นตามข้อมูลที่กรอก" />
      </div>
      <div className="me-form">
        <Choice label="หุ่น" options={FIGURES} value={profile.figure} onChange={(figure) => change({ figure })} />
        <div className="field-row">
          <NumberField
            label="ส่วนสูง"
            unit="ซม."
            value={profile.height}
            limits={LIMITS.height}
            onCommit={(height) => height && change({ height })}
          />
          <NumberField
            label="น้ำหนัก"
            unit="กก."
            value={profile.weight}
            limits={LIMITS.weight}
            onCommit={(weight) => weight && change({ weight })}
          />
        </div>
        <Choice label="รูปร่าง" options={SHAPES} value={profile.shape} onChange={(shape) => change({ shape })} />

        <fieldset className="choice">
          <legend>สีผิว</legend>
          <div className="skins">
            {SKINS.map((skin) => (
              <label key={skin.hex}>
                <input
                  type="radio"
                  name="skin"
                  checked={skin.hex === profile.skin}
                  onChange={() => change({ skin: skin.hex })}
                />
                <span style={{ background: skin.hex }} />
                <small>{skin.name}</small>
              </label>
            ))}
          </div>
        </fieldset>
        <div>
          <Choice
            label="โทนผิว"
            options={UNDERTONES}
            value={profile.undertone}
            onChange={(value) => change({ undertone: value })}
          />
          <p className="hint">{undertone?.hint}</p>
        </div>

        <fieldset className="choice">
          <legend>วัดตัวจริง (ไม่กรอกก็ได้)</legend>
          <div className="field-row">
            {MEASURES.map(({ id, name }) => (
              <NumberField
                key={id}
                label={name}
                unit="ซม."
                value={profile.custom[id]}
                placeholder={guess[id]}
                limits={LIMITS[id]}
                onCommit={(value) => measure(id, value)}
              />
            ))}
          </div>
          <p className="hint">ช่องว่างจะใช้ค่าประมาณสีจางจากส่วนสูงและน้ำหนัก</p>
        </fieldset>

        <div className="actions">
          <button type="button" className="button" onClick={onDone}>
            ไปลองชุด
          </button>
        </div>

        <section className="privacy">
          <h2>ข้อมูลของคุณ</h2>
          <p>ข้อมูลหุ่นและรูปเสื้อผ้าเก็บในเบราว์เซอร์เครื่องนี้เท่านั้น ไม่ได้ส่งออกไปที่ไหน</p>
          {confirming ? (
            <div className="actions">
              <button type="button" className="button danger-fill" onClick={onErase}>
                ลบทั้งหมดถาวร
              </button>
              <button type="button" className="button quiet" onClick={() => setConfirming(false)}>
                ไม่ลบ
              </button>
            </div>
          ) : (
            <button type="button" className="link" onClick={() => setConfirming(true)}>
              ลบข้อมูลทั้งหมดในเครื่องนี้
            </button>
          )}
        </section>
      </div>
    </main>
  );
}
