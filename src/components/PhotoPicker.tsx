import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import { KINDS } from '../data';
import { boundsOf, cutGarment, maskOf, plainMask, tidy, type ReadPhoto } from '../photo';
import { bestGuess, cutOut, MASK_SIDE, openPicture, type Guess, type Tap } from '../segment';
import type { Kind } from '../types';
import { Choice } from './Controls';

/** A tap lets the model find the edge; a stroke paints the garment by hand. Positions are 0..1 of the picture. */
type Mark = { type: 'tap'; tap: Tap } | { type: 'stroke'; keep: boolean; points: [number, number][] };
type Progress = 'reading' | 'ready' | 'failed';
type Tool = 'keep' | 'drop';

const BRUSH = 0.022;
/** Movement, as a share of the picture's width, that turns a tap into a stroke. */
const DRAG = 0.02;

const WIDTHS = [
  { id: '2', name: 'แคบ' },
  { id: '1', name: 'พอดี' },
  { id: '0', name: 'กว้าง' },
] as const;

function paintStroke(mask: Uint8Array, width: number, height: number, stroke: Extract<Mark, { type: 'stroke' }>) {
  const radius = Math.max(4, Math.max(width, height) * BRUSH);
  const cell = stroke.keep ? 0 : 1;
  const stamp = (cx: number, cy: number) => {
    for (let y = Math.max(0, Math.ceil(cy - radius)); y <= Math.min(height - 1, cy + radius); y++) {
      const reach = Math.sqrt(radius * radius - (y - cy) ** 2);
      const from = Math.max(0, Math.ceil(cx - reach));
      const to = Math.min(width - 1, Math.floor(cx + reach));
      if (to >= from) mask.fill(cell, y * width + from, y * width + to + 1);
    }
  };
  stroke.points.forEach(([x, y], i) => {
    const [fromX, fromY] = stroke.points[Math.max(0, i - 1)];
    const steps = Math.max(1, Math.ceil(Math.hypot((x - fromX) * width, (y - fromY) * height) / (radius / 2)));
    for (let step = 1; step <= steps; step++) {
      const t = step / steps;
      stamp((fromX + (x - fromX) * t) * width, (fromY + (y - fromY) * t) * height);
    }
  });
}

/** Shows the picture with everything outside the garment faded. */
function draw(target: HTMLCanvasElement, picture: HTMLCanvasElement, mask: Uint8Array | undefined, taps: Tap[]) {
  const { width, height } = picture;
  const pen = target.getContext('2d');
  if (!pen) return;
  pen.drawImage(picture, 0, 0);
  if (mask) {
    const image = pen.getImageData(0, 0, width, height);
    const { data } = image;
    for (let i = 0; i < mask.length; i++) {
      const x = i % width;
      const edge =
        !mask[i] && ((x > 0 && mask[i - 1]) || (x < width - 1 && mask[i + 1]) || mask[i - width] || mask[i + width]);
      if (edge) data.set([26, 28, 30], i * 4);
      else if (mask[i]) for (let c = 0; c < 3; c++) data[i * 4 + c] = data[i * 4 + c] * 0.18 + 236 * 0.82;
    }
    pen.putImageData(image, 0, 0);
  }
  const size = Math.max(width, height) * 0.011;
  for (const { x, y, keep } of taps) {
    pen.beginPath();
    pen.arc(x * width, y * height, size, 0, Math.PI * 2);
    pen.fillStyle = keep ? '#fff' : '#b3261e';
    pen.fill();
    pen.lineWidth = size * 0.4;
    pen.strokeStyle = keep ? '#1a1c1e' : '#fff';
    pen.stroke();
  }
}

interface PhotoPickerProps {
  picture: HTMLCanvasElement;
  /** Garments already taken from this picture. */
  taken: number;
  onUse: (read: ReadPhoto, kind: Kind) => void;
  onDone: () => void;
}

/** Lets the user point at one garment in a picture and take it out. */
export function PhotoPicker({ picture, taken, onUse, onDone }: PhotoPickerProps) {
  const { width, height } = picture;
  const [progress, setProgress] = useState<Progress>('reading');
  const [marks, setMarks] = useState<Mark[]>([]);
  const [live, setLive] = useState<Extract<Mark, { type: 'stroke' }>>();
  const [tool, setTool] = useState<Tool>('keep');
  const [kind, setKind] = useState<Kind>('tee');
  const [found, setFound] = useState<{ guesses: Guess[]; best: number }>();
  const [chosen, setChosen] = useState<number>();
  const canvas = useRef<HTMLCanvasElement>(null);
  const start = useRef<[number, number]>(undefined);

  useEffect(() => {
    let left = false;
    openPicture(picture).then(
      () => !left && setProgress('ready'),
      () => !left && setProgress('failed'),
    );
    return () => {
      left = true;
    };
  }, [picture]);

  const taps = useMemo(() => marks.flatMap((mark) => (mark.type === 'tap' ? [mark.tap] : [])), [marks]);
  const asked = JSON.stringify(taps);
  useEffect(() => {
    const spots = JSON.parse(asked) as Tap[];
    if (progress !== 'ready') return;
    if (!spots.some((tap) => tap.keep)) {
      setFound(undefined);
      return;
    }
    let left = false;
    cutOut(spots, width, height).then(
      (guesses) => !left && setFound({ guesses, best: bestGuess(guesses, spots, width, height) }),
      () => !left && setProgress('failed'),
    );
    return () => {
      left = true;
    };
  }, [asked, progress, width, height]);

  const index = chosen ?? found?.best ?? 1;
  const plain = useMemo(() => (progress === 'failed' ? plainMask(picture) : undefined), [progress, picture]);
  const base = useMemo(() => {
    if (!found) return plain;
    const touched = (JSON.parse(asked) as Tap[]).map(
      (tap) =>
        Math.min(height - 1, Math.floor(tap.y * height)) * width + Math.min(width - 1, Math.floor(tap.x * width)),
    );
    return tidy(maskOf(found.guesses[index].values, MASK_SIDE, width, height), width, touched);
  }, [found, index, asked, plain, width, height]);

  const mask = useMemo(() => {
    const strokes = [...marks, ...(live ? [live] : [])].filter((mark) => mark.type === 'stroke');
    if (strokes.length === 0) return base;
    const painted = base ? base.slice() : new Uint8Array(width * height).fill(1);
    strokes.forEach((stroke) => paintStroke(painted, width, height, stroke));
    return painted;
  }, [base, marks, live, width, height]);

  useEffect(() => {
    if (canvas.current) draw(canvas.current, picture, mask, taps);
  }, [picture, mask, taps]);

  const usable = useMemo(
    () => Boolean(mask) && boundsOf(mask as Uint8Array, width, height).filled > 0.004,
    [mask, width, height],
  );

  const spotOf = (event: PointerEvent<HTMLCanvasElement>): [number, number] => {
    const box = event.currentTarget.getBoundingClientRect();
    const inside = (value: number) => Math.min(0.999, Math.max(0, value));
    return [inside((event.clientX - box.left) / box.width), inside((event.clientY - box.top) / box.height)];
  };
  const press = (event: PointerEvent<HTMLCanvasElement>) => {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    start.current = spotOf(event);
  };
  const move = (event: PointerEvent<HTMLCanvasElement>) => {
    const from = start.current;
    if (!from) return;
    const spot = spotOf(event);
    if (live) setLive({ ...live, points: [...live.points, spot] });
    else if (Math.hypot(spot[0] - from[0], ((spot[1] - from[1]) * height) / width) > DRAG)
      setLive({ type: 'stroke', keep: tool === 'keep', points: [from, spot] });
  };
  const release = () => {
    const from = start.current;
    start.current = undefined;
    if (!from) return;
    const tap: Mark = { type: 'tap', tap: { x: from[0], y: from[1], keep: tool === 'keep' } };
    setMarks((list) => [...list, live ?? tap]);
    setLive(undefined);
  };
  const cancel = () => {
    start.current = undefined;
    setLive(undefined);
  };
  const reset = () => {
    setMarks([]);
    setFound(undefined);
    setChosen(undefined);
    setTool('keep');
  };

  const hint = {
    reading: 'กำลังอ่านรูป ครั้งแรกจะนานหน่อยเพราะต้องโหลดตัวช่วยแยกชุด แตะที่ชุดไว้ก่อนได้เลย',
    ready: found || marks.length > 0 ? 'ถ้ายังไม่ครบ แตะส่วนที่ขาดเพิ่ม หรือลากเพื่อระบายเอง' : 'แตะที่ชุดชิ้นที่ต้องการในรูป',
    failed: 'โหลดตัวช่วยแยกชุดไม่ได้ ลากระบายบนชุดเองได้ หรือปิดแล้วลองเพิ่มรูปใหม่อีกครั้ง',
  }[progress];

  return (
    <section className="picker" aria-label="เลือกชุดจากรูป">
      <div className="picker-view">
        <canvas
          ref={canvas}
          width={width}
          height={height}
          role="img"
          aria-label="รูปที่ส่งมา ส่วนที่จางคือส่วนที่จะตัดออก"
          onPointerDown={press}
          onPointerMove={move}
          onPointerUp={release}
          onPointerCancel={cancel}
        />
      </div>
      <div className="picker-form">
        <p className={progress === 'failed' ? 'notice' : 'picker-hint'} aria-live="polite">
          {hint}
        </p>
        <Choice<Tool>
          label="เมื่อแตะหรือลากบนรูป"
          options={[
            { id: 'keep', name: 'เอาส่วนนี้' },
            { id: 'drop', name: 'ไม่เอาส่วนนี้' },
          ]}
          value={tool}
          onChange={setTool}
        />
        {found && (
          <Choice
            label="ขอบเขตที่ตัด"
            options={[...WIDTHS]}
            value={String(index) as (typeof WIDTHS)[number]['id']}
            onChange={(id) => setChosen(Number(id))}
          />
        )}
        <div className="actions">
          <button
            type="button"
            className="button quiet"
            disabled={marks.length === 0}
            onClick={() => {
              setMarks((list) => list.slice(0, -1));
              setChosen(undefined);
            }}
          >
            ย้อนกลับ
          </button>
          <button type="button" className="button quiet" disabled={marks.length === 0} onClick={reset}>
            เริ่มใหม่
          </button>
        </div>
        <Choice label="ชิ้นนี้คือ" options={KINDS} value={kind} onChange={setKind} />
        <div className="actions">
          <button
            type="button"
            className="button"
            disabled={!usable}
            onClick={() => {
              if (!mask) return;
              onUse(cutGarment(picture, mask), kind);
              reset();
            }}
          >
            เก็บชิ้นนี้เข้าตู้
          </button>
          <button type="button" className="button quiet" onClick={onDone}>
            {taken > 0 ? 'เสร็จกับรูปนี้' : 'ข้ามรูปนี้'}
          </button>
        </div>
        {taken > 0 && <p className="picker-hint">เก็บจากรูปนี้แล้ว {taken} ชิ้น แตะชิ้นอื่นในรูปเดียวกันต่อได้</p>}
      </div>
    </section>
  );
}
