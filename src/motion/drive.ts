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
  const flangePx = W > H ? Math.max(96, Math.min(short * 0.3, 320)) : Math.max(80, Math.min(short * 0.28, H * 0.14, 320));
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
export function contentInsets(L: Layout) {
  const fl = FLANGE * L.k;
  const beltTop = L.cy + LAND * L.k - STRIP_Y1 * L.k;
  // side: also leave room for the prev/next pill that sits above the belt on the right
  if (L.W > L.H) return { mode: 'side' as const, left: L.cx + fl + 20, bottom: L.H - beltTop + 12 + 56 + 12 };
  return { mode: 'bottom' as const, left: 0, bottom: L.H - (L.cy - fl) + 12 };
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
  pulley: HTMLElement;
  ring: HTMLElement;
  ringClip: HTMLElement;
  strip: HTMLElement;
  stripClip: HTMLElement;
  light: HTMLElement;
  shadow: HTMLElement;
  beltShadow: HTMLElement;
  pulleyHit: HTMLElement;
  beltHit: HTMLElement;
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
  // light on the metal (static), contact shadows (static)
  const fl = FLANGE * L.k;
  Object.assign(el.light.style, { width: `${2 * fl}px`, height: `${2 * fl}px`, left: `${L.cx - fl}px`, top: `${L.cy - fl}px` });
  Object.assign(el.shadow.style, { width: `${2.1 * fl}px`, height: `${2.1 * fl}px`, left: `${L.cx - fl * 0.98}px`, top: `${L.cy - fl * 0.94}px` });
  Object.assign(el.beltShadow.style, { left: `${L.cx}px`, top: `${L.cy + (LAND + BELT_BACK) * L.k - 2}px`, width: `${L.W - L.cx}px` });
  // hit areas: the whole pulley disc, and the belt band (with a comfortable touch margin)
  Object.assign(el.pulleyHit.style, { width: `${2 * fl}px`, height: `${2 * fl}px`, left: `${L.cx - fl}px`, top: `${L.cy - fl}px` });
  const pad = Math.max(12, 22 - h / 2);
  Object.assign(el.beltHit.style, { left: `${L.cx + fl * 0.6}px`, top: `${top - pad}px`, width: `${L.W - L.cx - fl * 0.6}px`, height: `${h + 2 * pad}px` });
}

/** Per-frame: only transforms (GPU), nothing that triggers layout. */
export function renderDrive(el: DriveElements, L: Layout, p: number) {
  const { s, theta, beltShift } = kinematics(L, p);
  const rot = `rotate(${theta}rad)`;
  el.pulley.style.transform = rot;
  el.ring.style.transform = rot;
  const o = ((beltShift % L.tile) + L.tile) % L.tile; // 0..tile, periodic → no visible wrap
  el.strip.style.transform = `translate3d(${o}px,0,0)`;
  return { s, theta, stripOffset: o };
}
