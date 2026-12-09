/**
 * The timing drive on screen: geometry, layout and rendering.
 *
 * Mechanics (lengths in mm, from tools/motion/drive.json, same numbers as the render):
 *   HTD 8M belt, pitch p = 8 mm, pulley Z = 24 teeth
 *   pitch radius r = Z·p / 2π = 30.558 mm  →  one turn moves the belt Z·p = 192 mm
 *
 * Kinematics (no slip): s = r·θ
 *   s  belt displacement = content displacement = p_progress · W   (px)
 *   θ  pulley angle = dir · s / (r · k)                            (rad)
 *   k  px per mm on this screen; dir = +1 LTR, −1 RTL
 *
 * Layers: pulley (rotates), belt wrapped on the pulley (rotates with it, clipped
 * to the wrap arc), straight belt (translates by s mod tile), static light and
 * contact shadows. Teeth stay engaged by construction: at θ = 0 a belt tooth is
 * centred on the bottom tangent point in both the ring and the strip.
 */
import D from '../../tools/motion/drive.json';

export const PITCH = D.pitch;
export const TEETH = D.teeth;
export const PITCH_RADIUS = (TEETH * PITCH) / (2 * Math.PI);
export const LAND = PITCH_RADIUS - D.pitchLineDifferential;
export const BELT_BACK = D.belt.totalHeight - D.belt.toothHeight;
export const FLANGE = D.pulley.flangeRadius;
const FRAME = D.render.frameMm; // pulley/ring image side (mm)
const STRIP_N = D.render.stripPitches;
const STRIP_Y0 = -BELT_BACK - 0.6; // strip image bottom edge (mm, land at 0)
const STRIP_Y1 = D.belt.toothHeight + 0.6; // strip image top edge

export interface Layout {
  W: number;
  H: number;
  k: number; // px per mm
  cx: number; // pulley axis on screen
  cy: number;
  dir: 1 | -1;
  tile: number; // strip tile length in px (N pitches)
}

/** Pulley at the bottom-left, cut by the left edge, belt along the bottom. Same side in both languages. */
export function computeLayout(W: number, H: number, dir: 1 | -1, safeBottom = 0): Layout {
  const short = Math.min(W, H);
  // landscape: a column on the left; portrait: a band at the bottom, kept under ~30 % of the height
  const flangePx = W > H ? Math.max(76, Math.min(short * 0.22, 240)) : Math.max(H < 600 ? 38 : 42, Math.min(short * 0.21, H < 700 ? H * 0.068 : H * 0.079, 240));
  const k = flangePx / FLANGE;
  const cx = flangePx * 0.42;
  const cy = H - safeBottom - Math.max(10, H * 0.02) - (LAND + BELT_BACK) * k;
  return { W, H, k, cx, cy, dir, tile: STRIP_N * PITCH * k };
}

/**
 * Room the screens must leave for the drive.
 * Portrait: the drive takes a band at the bottom (pulley top + gap).
 * Landscape: the pulley takes the left column, the belt a thin band at the bottom.
 * Physical left in both languages, because the pulley stays left.
 */
/** Width of the soft edge in front of the drive, px. */
export const fadeWidth = (L: Layout) => Math.round(Math.min(72, Math.max(28, Math.min(L.W, L.H) * 0.06)));

export function contentInsets(L: Layout) {
  const fl = FLANGE * L.k;
  const fade = fadeWidth(L);
  const beltTop = L.cy + LAND * L.k - STRIP_Y1 * L.k;
  // side: content starts after the pulley and its fade, and stops above the belt
  if (L.W > L.H) return { mode: 'side' as const, left: L.cx + fl + fade + 8, bottom: L.H - beltTop + 12, fade, beltTop };
  return { mode: 'bottom' as const, left: 0, bottom: L.H - (L.cy - fl) + 12, fade, beltTop };
}

/** Everything the view needs for a given progress. */
export function kinematics(L: Layout, p: number) {
  const s = p * L.W; // belt (and content) displacement, px
  const theta = (L.dir * s) / (PITCH_RADIUS * L.k); // rad, + = clockwise on screen
  const beltShift = -L.dir * s; // straight strand moves opposite the reading direction
  return { s, theta, beltShift };
}

export interface DriveElements {
  root: HTMLElement; // positioned full-screen layer
  pulley: HTMLElement; // holds the photographic frames
  frames: HTMLElement[]; // frame i = pulley turned i·(15°/N) clockwise, under a fixed light
  ring: HTMLElement;
  ringClip: HTMLElement;
  strip: HTMLElement;
  stripClip: HTMLElement;
  beltShadow: HTMLElement;
  pulleyHit: HTMLElement;
  beltHit: HTMLElement;
}

/** The pulley looks the same every tooth (15°): pick the two frames around θ and turn each by what is left. */
export function frameBlend(theta: number, n: number) {
  const period = (2 * Math.PI) / TEETH;
  const step = period / n;
  const m = ((theta % period) + period) % period; // 0..period
  const a = Math.min(n - 1, Math.floor(m / step));
  const rest = m - a * step; // 0..step
  return { a, b: (a + 1) % n, rotA: rest, rotB: rest - step, t: rest / step, step };
}

/** Size and place the static parts for a layout (on load and on resize). */
export function placeDrive(el: DriveElements, L: Layout): void {
  const img = FRAME * L.k;
  const half = img / 2;
  for (const node of [el.pulley, el.ring]) {
    Object.assign(node.style, { width: `${img}px`, height: `${img}px`, left: `${L.cx - half}px`, top: `${L.cy - half}px` });
  }
  // wrap arc: the belt is visible on the pulley only left of the axis and below it
  Object.assign(el.ringClip.style, { left: '0px', top: `${L.cy}px`, width: `${L.cx}px`, height: `${L.H - L.cy}px` });
  el.ring.style.left = `${L.cx - half}px`;
  el.ring.style.top = `${-half}px`; // inside ringClip, whose top is cy
  // straight belt: from the bottom tangent point to the right edge
  const h = (STRIP_Y1 - STRIP_Y0) * L.k;
  const top = L.cy + LAND * L.k - STRIP_Y1 * L.k;
  Object.assign(el.stripClip.style, { left: `${L.cx}px`, top: `${top}px`, width: `${L.W - L.cx}px`, height: `${h}px` });
  Object.assign(el.strip.style, {
    left: `${-L.tile - (PITCH / 2) * L.k}px`,
    width: `${L.W - L.cx + 3 * L.tile}px`,
    height: `${h}px`,
    backgroundSize: `${L.tile}px ${h}px`,
  });
  // contact shadow under the straight belt (the pulley's shadow is in its frames)
  const fl = FLANGE * L.k;
  Object.assign(el.beltShadow.style, { left: `${L.cx}px`, top: `${L.cy + (LAND + BELT_BACK) * L.k - 2}px`, width: `${L.W - L.cx}px` });
  // hit areas: the whole pulley disc, and the belt band (with a comfortable touch margin)
  Object.assign(el.pulleyHit.style, { width: `${2 * fl}px`, height: `${2 * fl}px`, left: `${L.cx - fl}px`, top: `${L.cy - fl}px` });
  const pad = Math.max(12, 22 - h / 2);
  Object.assign(el.beltHit.style, { left: `${L.cx + fl * 0.6}px`, top: `${top - pad}px`, width: `${L.W - L.cx - fl * 0.6}px`, height: `${h + 2 * pad}px` });
}

/** Per-frame: only transforms (GPU), nothing that triggers layout. */
export function renderDrive(el: DriveElements, L: Layout, p: number) {
  const { s, theta, beltShift } = kinematics(L, p);
  // pulley: two neighbouring frames, each turned by the remainder, cross-faded
  const f = frameBlend(theta, el.frames.length);
  el.frames.forEach((fr, i) => {
    if (i === f.a) {
      fr.style.transform = `rotate(${f.rotA}rad)`;
      fr.style.opacity = '1';
      fr.style.zIndex = '1';
    } else if (i === f.b) {
      fr.style.transform = `rotate(${f.rotB}rad)`;
      fr.style.opacity = String(f.t);
      fr.style.zIndex = '2'; // the next frame fades in over the current one
    } else if (fr.style.opacity !== '0') {
      fr.style.opacity = '0';
    }
  });
  el.ring.style.transform = `rotate(${theta}rad)`;
  const o = ((beltShift % L.tile) + L.tile) % L.tile; // 0..tile, periodic → no visible wrap
  el.strip.style.transform = `translate3d(${o}px,0,0)`;
  return { s, theta, stripOffset: o, frame: f };
}
