import { useId } from 'react';
import { PALETTE } from '../catalog';
import { colorName } from '../color';
import { PATTERN_NAMES } from '../data';
import type { Pattern } from '../types';
import { Choice } from './Controls';

interface SwatchesProps {
  label: string;
  value: string;
  onChange: (color: string) => void;
}

/** Ready colours next to a free picker, for anything in between. */
function Swatches({ label, value, onChange }: SwatchesProps) {
  const group = useId();
  return (
    <fieldset className="choice swatches">
      <legend>
        {label} <output>{colorName(value)}</output>
      </legend>
      <div className="choice-row">
        <label className="swatch-own" title="เลือกสีเองได้ทุกสี">
          <input
            type="color"
            aria-label={`${label} เลือกเองได้ทุกสี`}
            value={value}
            onChange={(event) => onChange(event.target.value)}
          />
          <span>สีอื่น</span>
        </label>
        {PALETTE.map(({ hex, name }) => (
          <label key={hex} className="swatch" title={name}>
            <input type="radio" name={group} aria-label={name} checked={hex === value} onChange={() => onChange(hex)} />
            <span style={{ background: hex }} />
          </label>
        ))}
      </div>
    </fieldset>
  );
}

const PATTERNS = (Object.entries(PATTERN_NAMES) as [Pattern, string][]).map(([id, name]) => ({ id, name }));

interface ColorFieldsProps {
  color: string;
  accent: string;
  pattern: Pattern;
  onChange: (part: { color?: string; accent?: string; pattern?: Pattern }) => void;
}

export function ColorFields({ color, accent, pattern, onChange }: ColorFieldsProps) {
  return (
    <>
      <Swatches label="สีหลัก" value={color} onChange={(next) => onChange({ color: next })} />
      <Choice label="ลาย" options={PATTERNS} value={pattern} onChange={(next) => onChange({ pattern: next })} />
      {pattern !== 'plain' && (
        <Swatches label="สีของลาย" value={accent} onChange={(next) => onChange({ accent: next })} />
      )}
    </>
  );
}
