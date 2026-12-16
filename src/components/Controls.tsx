import { useId, type ReactNode } from 'react';
import { LIGHTS, SCENES } from '../data';
import type { LightId, SceneId } from '../types';

interface Option<T extends string> {
  id: T;
  name: string;
}

interface ChoiceProps<T extends string> {
  label: string;
  options: Option<T>[];
  value: T;
  onChange: (value: T) => void;
}

/** One-of-many picker built on radio inputs, so the arrow keys work. */
export function Choice<T extends string>({ label, options, value, onChange }: ChoiceProps<T>) {
  const group = useId();
  return (
    <fieldset className="choice">
      <legend>{label}</legend>
      <div className="choice-row">
        {options.map((option) => (
          <label key={option.id} className="chip">
            <input type="radio" name={group} checked={option.id === value} onChange={() => onChange(option.id)} />
            <span>{option.name}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function Strip({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div className="strip" role="radiogroup" aria-label={name}>
      <span className="strip-name" aria-hidden="true">
        {name}
      </span>
      <div className="strip-row">{children}</div>
    </div>
  );
}

interface PlacePickerProps {
  scene: SceneId;
  light: LightId;
  onScene: (scene: SceneId) => void;
  onLight: (light: LightId) => void;
}

export function PlacePicker({ scene, light, onScene, onLight }: PlacePickerProps) {
  return (
    <div className="place">
      <Strip name="ฉาก">
        {SCENES.map((item) => (
          <label key={item.id} className="chip">
            <input type="radio" name="scene" checked={item.id === scene} onChange={() => onScene(item.id)} />
            <span>
              <i style={{ background: `linear-gradient(${item.behind[0]} 50%, ${item.behind[1] ?? '#c9cccd'} 50%)` }} />
              {item.name}
            </span>
          </label>
        ))}
      </Strip>
      <Strip name="แสง">
        {LIGHTS.map((item) => (
          <label key={item.id} className="chip" title={item.hint}>
            <input type="radio" name="light" checked={item.id === light} onChange={() => onLight(item.id)} />
            <span>
              <i style={{ background: `linear-gradient(${item.sky[0]}, ${item.sky[1]})` }} />
              {item.name}
            </span>
          </label>
        ))}
      </Strip>
    </div>
  );
}
