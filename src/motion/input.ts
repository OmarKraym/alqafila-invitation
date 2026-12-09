/**
 * The three ways to move the drive, all feeding the same engine:
 *   1. content swipe  — horizontal swipe on the screens (vertical scroll stays native)
 *   2. belt drag      — drag the straight belt left/right
 *   3. pulley turn    — rotate the pulley around its axis (any angle, either way)
 * plus buttons, arrow keys and horizontal wheel / trackpad.
 *
 * Every input converts its own motion into dp (sections) with the same
 * kinematics, so the three stay in lock-step: what the finger drags follows
 * the finger exactly.
 */
import type { MotionEngine } from './engine';
import { PITCH_RADIUS, type Layout } from './drive';

const AXIS_LOCK = 8; // px before a content gesture is decided
const NO_DRAG = 'input, textarea, select, [contenteditable], [data-no-drag]';

export interface InputTargets {
  stage: HTMLElement; // the screens
  belt: HTMLElement; // belt hit area
  pulley: HTMLElement; // pulley hit area
}

export function attachInput(engine: MotionEngine, t: InputTargets, layout: () => Layout): () => void {
  const off: (() => void)[] = [];
  const on = <K extends keyof HTMLElementEventMap>(el: HTMLElement | Window, type: K, fn: (e: HTMLElementEventMap[K]) => void, opts?: AddEventListenerOptions) => {
    el.addEventListener(type, fn as EventListener, opts);
    off.push(() => el.removeEventListener(type, fn as EventListener, opts));
  };
  let suppressClick = false;

  /* ---------------------------------------------- 1. content swipe */
  {
    let id: number | null = null;
    let x0 = 0, y0 = 0, lastX = 0, t0 = 0;
    let state: 'idle' | 'pending' | 'drag' = 'idle';
    on(t.stage, 'pointerdown', (e) => {
      if (id !== null || (e.pointerType === 'mouse' && e.button !== 0)) return;
      if ((e.target as Element).closest(NO_DRAG)) return;
      id = e.pointerId; x0 = lastX = e.clientX; y0 = e.clientY; t0 = performance.now(); state = 'pending';
    });
    on(t.stage, 'pointermove', (e) => {
      if (e.pointerId !== id) return;
      if (state === 'pending') {
        const dx = e.clientX - x0, dy = e.clientY - y0;
        if (Math.abs(dy) > AXIS_LOCK && Math.abs(dy) >= Math.abs(dx)) { state = 'idle'; id = null; return; } // vertical: leave it to scrolling
        if (Math.abs(dx) <= AXIS_LOCK) return;
        state = 'drag';
        lastX = x0; // catch up with the finger: the content stays exactly under it
        t.stage.setPointerCapture(e.pointerId);
        engine.beginDrag(t0);
        document.documentElement.classList.add('is-dragging');
      }
      if (state !== 'drag') return;
      e.preventDefault();
      const L = layout();
      engine.dragBy((-L.dir * (e.clientX - lastX)) / L.W);
      lastX = e.clientX;
    });
    const end = (e: PointerEvent, cancel: boolean) => {
      if (e.pointerId !== id) return;
      if (state === 'drag') {
        suppressClick = !cancel;
        cancel ? engine.cancelDrag() : engine.endDrag();
        document.documentElement.classList.remove('is-dragging');
      }
      state = 'idle'; id = null;
    };
    on(t.stage, 'pointerup', (e) => end(e, false));
    on(t.stage, 'pointercancel', (e) => end(e, true));
    // only our own capture counts: the browser's implicit touch capture on the
    // touched element is released (and reported) the moment we capture the stage
    on(t.stage, 'lostpointercapture', (e) => { if (e.target === t.stage) end(e, true); });
    // a swipe that started on a link or button must not also click it
    on(t.stage, 'click', (e) => {
      if (suppressClick) { e.preventDefault(); e.stopPropagation(); }
      suppressClick = false;
    }, { capture: true });
  }

  /* ---------------------------------------------- 2. belt drag */
  dragHandle(t.belt, {
    start() { engine.beginDrag(); },
    move(e, last) {
      const L = layout();
      engine.dragBy((-L.dir * (e.clientX - last.clientX)) / L.W);
    },
    end(cancel) { cancel ? engine.cancelDrag() : engine.endDrag(); },
  }, on);

  /* ---------------------------------------------- 3. pulley rotation */
  {
    let prevAngle = 0;
    const angleOf = (e: PointerEvent) => {
      const r = t.pulley.getBoundingClientRect();
      const dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
      return { a: Math.atan2(dy, dx), d: Math.hypot(dx, dy) };
    };
    dragHandle(t.pulley, {
      start(e) { prevAngle = angleOf(e).a; engine.beginDrag(); },
      move(e) {
        const { a, d } = angleOf(e);
        if (d < 10) return; // too close to the axis: angle is noise
        let da = a - prevAngle; // unwrap: turning past ±180° keeps counting
        if (da > Math.PI) da -= 2 * Math.PI;
        else if (da < -Math.PI) da += 2 * Math.PI;
        prevAngle = a;
        const L = layout();
        // θ = dir·s/(r·k)  ⇒  ds = dir·dθ·r·k   (screen angle: + = clockwise)
        engine.dragBy((L.dir * da * PITCH_RADIUS * L.k) / L.W);
      },
      end(cancel) { cancel ? engine.cancelDrag() : engine.endDrag(); },
    }, on);
  }

  /* ---------------------------------------------- keys, wheel */
  on(window, 'keydown', (e) => {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
    if ((e.target as Element)?.closest?.('input, textarea, select, [contenteditable]')) return;
    const L = layout();
    const next = L.dir === 1 ? 'ArrowRight' : 'ArrowLeft';
    const prev = L.dir === 1 ? 'ArrowLeft' : 'ArrowRight';
    if (e.key === next) engine.goTo(engine.active + 1);
    else if (e.key === prev) engine.goTo(engine.active - 1);
    else if (e.key === 'Home') engine.goTo(0);
    else if (e.key === 'End') engine.goTo(99);
    else return;
    e.preventDefault();
  });
  {
    let timer = 0;
    on(t.stage, 'wheel', (e) => {
      if (Math.abs(e.deltaX) <= Math.abs(e.deltaY) || e.ctrlKey) return; // vertical wheel scrolls
      e.preventDefault();
      if (!timer) engine.beginDrag();
      const L = layout();
      engine.dragBy((L.dir * e.deltaX) / L.W);
      clearTimeout(timer);
      timer = window.setTimeout(() => { timer = 0; engine.endDrag(); }, 140);
    }, { passive: false });
  }

  return () => off.forEach((f) => f());
}

interface Handlers {
  start(e: PointerEvent): void;
  move(e: PointerEvent, last: PointerEvent): void;
  end(cancel: boolean): void;
}

/** A direct-manipulation handle: captures the pointer at once (touch-action: none in CSS). */
function dragHandle(el: HTMLElement, h: Handlers, on: <K extends keyof HTMLElementEventMap>(el: HTMLElement, type: K, fn: (e: HTMLElementEventMap[K]) => void) => void) {
  let id: number | null = null;
  let last: PointerEvent | null = null;
  on(el, 'pointerdown', (e) => {
    if (id !== null || (e.pointerType === 'mouse' && e.button !== 0)) return;
    id = e.pointerId; last = e;
    el.setPointerCapture(e.pointerId);
    document.documentElement.classList.add('is-dragging');
    h.start(e);
    e.preventDefault();
  });
  on(el, 'pointermove', (e) => {
    if (e.pointerId !== id || !last) return;
    h.move(e, last);
    last = e;
  });
  const end = (e: PointerEvent, cancel: boolean) => {
    if (e.pointerId !== id) return;
    id = null; last = null;
    document.documentElement.classList.remove('is-dragging');
    h.end(cancel);
  };
  on(el, 'pointerup', (e) => end(e, false));
  on(el, 'pointercancel', (e) => end(e, true));
  on(el, 'lostpointercapture', (e) => { if (e.target === el) end(e, true); });
}
