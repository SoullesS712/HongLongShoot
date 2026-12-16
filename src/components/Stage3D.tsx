import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import type { Light } from '../data';
import type { ButtonState, Profile, Wearing } from '../types';
import { buildFigure, type BuiltFigure } from '../three/figure';
import { balanced, RIGS } from '../three/lights';
import { describe } from './Stage';

export interface Stage3DProps {
  profile: Profile;
  wearing: Wearing;
  button: ButtonState;
  tuck: boolean;
  light: Light;
  /** The first picture is on screen. */
  onReady: () => void;
  /** The device cannot show WebGL. */
  onFail: () => void;
}

const VIEWS = [
  { name: 'หน้า', angle: 0 },
  { name: 'ข้าง', angle: Math.PI / 2 },
  { name: 'หลัง', angle: Math.PI },
];
const DISTANCE = 620;

/** Owns the WebGL side. It draws only when something changed, so an idle page costs no battery. */
class Room {
  readonly canvas: HTMLCanvasElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(20, 1, 100, 2000);
  private readonly turntable = new THREE.Group();
  private readonly sun = new THREE.DirectionalLight();
  private readonly sky = new THREE.HemisphereLight();
  private readonly floor: THREE.Mesh<THREE.PlaneGeometry, THREE.ShadowMaterial>;
  private figure?: BuiltFigure;
  private frame = 0;
  private height = 165;
  private target = 0;

  constructor(private readonly host: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.canvas = this.renderer.domElement;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.VSMShadowMap;
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.6;
    Object.assign(this.sun.shadow.camera, { left: -150, right: 150, top: 150, bottom: -150, near: 50, far: 900 });
    this.floor = new THREE.Mesh(new THREE.PlaneGeometry(900, 500), new THREE.ShadowMaterial({ opacity: 0.3 }));
    this.floor.rotation.x = -Math.PI / 2;
    this.floor.receiveShadow = true;
    this.scene.add(this.turntable, this.sun, this.sun.target, this.sky, this.floor);
    // Phones take the graphics memory back while the browser is in the background.
    this.canvas.addEventListener('webglcontextrestored', () => this.draw());
    host.prepend(this.canvas);
  }

  setLight(light: Light) {
    const { sun, shadow } = RIGS[light.id];
    const colors = balanced(light);
    // three.js divides by pi when it lights matte surfaces, so full brightness is pi.
    this.sun.color.setRGB(...colors.sun);
    this.sun.intensity = Math.PI;
    this.sun.position
      .set(...sun.from)
      .normalize()
      .multiplyScalar(420)
      .add(new THREE.Vector3(0, 80, 0));
    this.sun.target.position.set(0, 80, 0);
    this.sun.shadow.radius = sun.blur;
    this.sky.color.setRGB(...colors.above);
    this.sky.groundColor.setRGB(...colors.below);
    this.sky.intensity = Math.PI;
    this.floor.material.opacity = shadow;
    this.draw();
  }

  setFigure(figure: BuiltFigure, height: number) {
    this.turntable.clear();
    this.figure?.dispose();
    this.figure = figure;
    this.turntable.add(figure.group);
    this.height = height;
    this.resize();
  }

  /** Matches the framing of the 2D scene behind the canvas: feet and head land in the same places. */
  resize() {
    const { clientWidth: width, clientHeight: height } = this.host;
    if (!width || !height) return;
    const full = this.height + 42;
    const aspect = width / height;
    const shown = aspect > 1.6 ? (full * 1.6) / aspect : full;
    const middle = shown / 2 - 24;
    this.renderer.setSize(width, height, false);
    this.camera.aspect = aspect;
    this.camera.fov = (2 * Math.atan(shown / 2 / DISTANCE) * 180) / Math.PI;
    this.camera.position.set(0, middle + 60, DISTANCE);
    this.camera.lookAt(0, middle, 0);
    this.camera.updateProjectionMatrix();
    this.draw();
  }

  get angle() {
    return this.turntable.rotation.y;
  }

  turnBy(amount: number) {
    this.target = this.angle + amount;
    this.turntable.rotation.y = this.target;
    this.draw();
  }

  /** Goes the short way round. */
  turnTo(angle: number, animate: boolean) {
    const full = Math.PI * 2;
    const gap = ((((angle - this.angle) % full) + full * 1.5) % full) - Math.PI;
    this.target = this.angle + gap;
    if (!animate) this.turntable.rotation.y = this.target;
    this.draw();
  }

  draw() {
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      const gap = this.target - this.angle;
      this.turntable.rotation.y = Math.abs(gap) < 0.004 ? this.target : this.angle + gap * 0.16;
      this.renderer.render(this.scene, this.camera);
      this.canvas.dataset.triangles = String(this.renderer.info.render.triangles);
      if (this.angle !== this.target) this.draw();
    });
  }

  dispose() {
    cancelAnimationFrame(this.frame);
    this.figure?.dispose();
    this.floor.geometry.dispose();
    this.floor.material.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.canvas.remove();
  }
}

export default function Stage3D({ profile, wearing, button, tuck, light, onReady, onFail }: Stage3DProps) {
  const host = useRef<HTMLDivElement>(null);
  const room = useRef<Room>(undefined);
  const [ready, setReady] = useState(false);
  const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  // The wearing object is rebuilt on every render; its content decides whether the figure has to be.
  const outfit = JSON.stringify({ profile, wearing, button, tuck });

  useEffect(() => {
    const element = host.current as HTMLDivElement;
    let current: Room;
    try {
      current = new Room(element);
    } catch {
      onFail();
      return undefined;
    }
    room.current = current;
    const observer = new ResizeObserver(() => current.resize());
    observer.observe(element);
    return () => {
      observer.disconnect();
      current.dispose();
      room.current = undefined;
    };
  }, [onFail]);

  useEffect(() => room.current?.setLight(light), [light]);

  useEffect(() => {
    let stale = false;
    const next = JSON.parse(outfit) as Pick<Stage3DProps, 'profile' | 'wearing' | 'button' | 'tuck'>;
    const show = (figure?: BuiltFigure) => {
      if (stale || !room.current) {
        figure?.dispose();
        return;
      }
      if (!figure) return;
      room.current.setFigure(figure, next.profile.height);
      // Runs in the same frame, right after the drawing it waits for.
      requestAnimationFrame(() => {
        if (stale) return;
        setReady(true);
        onReady();
      });
      // The smooth cut answers at once; the same clothes with their folds follow when they are ready.
      if (!figure.settled) buildFigure(next).then(show).catch(onFail);
    };
    buildFigure(next, true).then(show).catch(onFail);
    return () => {
      stale = true;
    };
  }, [outfit, onReady, onFail]);

  return (
    <div
      ref={host}
      className={`room${ready ? ' is-ready' : ''}`}
      role="application"
      aria-label={`หุ่น 3D ใส่${describe(wearing)} กดลูกศรซ้ายขวาเพื่อหมุน`}
      tabIndex={0}
      onKeyDown={(event) => {
        if (event.key === 'ArrowLeft') room.current?.turnBy(-0.2);
        if (event.key === 'ArrowRight') room.current?.turnBy(0.2);
      }}
      onPointerDown={(event) => {
        if (event.target === room.current?.canvas) event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={(event) => {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) room.current?.turnBy(event.movementX * 0.011);
      }}
    >
      <div className="views">
        {VIEWS.map((view) => (
          <button key={view.name} type="button" onClick={() => room.current?.turnTo(view.angle, !still())}>
            {view.name}
          </button>
        ))}
      </div>
    </div>
  );
}
