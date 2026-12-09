/**
 * Wires the drive to a page that has the two-screen markup
 * (src/render/page.js, or prototype/index.html):
 *   #stage > #track > #s1, #s2     .bar-tab[data-go]   #prev #next #count #announce
 *   #drive with .pulley (frames are added here) .ring .ring-clip .strip .strip-clip
 *          .belt-shadow .pulley-hit .belt-hit
 * Language and direction come from <html lang dir>.
 */
import { MotionEngine } from './engine';
import { attachInput } from './input';
import { computeLayout, contentInsets, placeDrive, renderDrive, kinematics, PITCH_RADIUS, FLANGE, type Layout, type DriveElements } from './drive';
import ringFull from './assets/belt-ring.webp';
import ringHalf from './assets/belt-ring-half.webp';
import stripUrl from './assets/belt-strip.webp';
import assetMeta from './assets/drive-assets.json';

const SCREEN2_HASHES = ['#s2', '#history'];

// pulley-fNN.webp (full) and pulley-fNN-half.webp, NN = 0 … frames-1, bundled with hashed names
const frameFiles = import.meta.glob<string>('./assets/pulley-f*.webp', { eager: true, query: '?url', import: 'default' });
const PULLEY_FRAMES: [string, string][] = Array.from({ length: assetMeta.frames }, (_, i) => {
  const nn = String(i).padStart(2, '0');
  return [frameFiles[`./assets/pulley-f${nn}.webp`], frameFiles[`./assets/pulley-f${nn}-half.webp`]];
});

export function startDriveApp(opts: { debug?: boolean } = {}) {
  const root = document.documentElement;
  const dir: 1 | -1 = root.dir === 'rtl' ? -1 : 1;
  const $ = <T extends HTMLElement>(s: string) => document.querySelector(s) as T;

  // the pulley's photographic frames (see tools/motion/render_real.py)
  const pulleyBox = $('.pulley');
  const full = assetMeta.squarePx, half = Math.floor(full / 2);
  const frames = PULLEY_FRAMES.map(([big, small], i) => {
    const img = document.createElement('img');
    img.className = 'pulley-frame';
    img.alt = '';
    img.draggable = false;
    img.decoding = 'async';
    if (i > 1) img.setAttribute('fetchpriority', 'low');
    img.srcset = `${small} ${half}w, ${big} ${full}w`;
    img.src = big;
    img.style.opacity = i === 0 ? '1' : '0';
    pulleyBox.append(img);
    return img;
  });
  const el: DriveElements = {
    root: $('#drive'),
    pulley: pulleyBox, frames, ring: $('.ring'), ringClip: $('.ring-clip'),
    strip: $('.strip'), stripClip: $('.strip-clip'), beltShadow: $('.belt-shadow'),
    pulleyHit: $('.pulley-hit'), beltHit: $('.belt-hit'),
  };
  const ring = el.ring as HTMLImageElement;
  ring.srcset = `${ringHalf} ${half}w, ${ringFull} ${full}w`;
  ring.src = ringFull;
  el.strip.style.backgroundImage = `url(${stripUrl})`;

  const track = $('#track');
  const screens = [$('#s1'), $('#s2')];
  const tabs = [...document.querySelectorAll<HTMLAnchorElement>('.bar-tab')];
  // optional step buttons (the header tabs already give direct navigation)
  const prev = document.querySelector<HTMLButtonElement>('#prev');
  const next = document.querySelector<HTMLButtonElement>('#next');
  const count = document.getElementById('count');
  const announce = document.getElementById('announce');
  const hud = document.getElementById('hud');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');

  let L: Layout;
  function layout() {
    const W = root.clientWidth, H = root.clientHeight;
    L = computeLayout(W, H, dir);
    placeDrive(el, L);
    const ins = contentInsets(L);
    root.style.setProperty('--inset-left', `${ins.left}px`);
    root.style.setProperty('--inset-bottom', `${ins.bottom}px`);
    const beltTop = ins.beltTop;
    root.style.setProperty('--belt-band', `${H - beltTop}px`);
    // the soft edge in front of the drive (see .stage in main.css)
    // bottom edge of the content. Portrait: a straight edge just above the pulley, so whole lines
    // fade together. Landscape: the belt, with the round edge around the pulley.
    const contentBottom = ins.mode === 'bottom' ? L.cy - FLANGE * L.k - 4 : beltTop;
    root.style.setProperty('--belt-top', `${contentBottom}px`);
    root.style.setProperty('--view-h', `${H}px`);
    root.style.setProperty('--axis-x', `${L.cx}px`);
    root.style.setProperty('--axis-y', `${L.cy}px`);
    root.style.setProperty('--pulley-r', `${FLANGE * L.k}px`);
    root.style.setProperty('--fade', `${ins.fade}px`);
    root.dataset.drive = ins.mode;
    const sizes = `${Math.round(parseFloat(el.pulley.style.width))}px`;
    frames.forEach((f) => ((f as HTMLImageElement).sizes = sizes));
    ring.sizes = sizes;
  }

  /**
   * Fit each screen to the height it has, so nothing needs vertical scrolling.
   * --fit (0.4 … 1) shrinks spacing and display sizes (title, year, images,
   * countdown); body text keeps its size. If even 0.4 does not fit, the screen
   * scrolls as before rather than shrinking text below a readable size.
   */
  function fit() {
    for (const s of screens) {
      const inner = s.querySelector<HTMLElement>('.screen-in');
      if (!inner) continue;
      const cs = getComputedStyle(s);
      const avail = s.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
      const fits = (f: number) => { s.style.setProperty('--fit', String(f)); return inner.scrollHeight <= avail + 1; };
      if (fits(1)) continue;
      let lo = 0.4, hi = 1;
      if (!fits(lo)) continue; // too small even at 0.4: keep it and let it scroll
      for (let i = 0; i < 7; i++) { const mid = (lo + hi) / 2; if (fits(mid)) lo = mid; else hi = mid; }
      fits(lo);
    }
  }

  let shown = -1;
  function render(p: number) {
    const { s, theta, stripOffset } = renderDrive(el, L, p);
    track.style.transform = `translate3d(${-L.dir * s}px,0,0)`;
    const i = Math.round(Math.min(screens.length - 1, Math.max(0, p)));
    if (i !== shown) {
      shown = i;
      tabs.forEach((t, k) => (k === i ? t.setAttribute('aria-current', 'true') : t.removeAttribute('aria-current')));
      if (count) count.textContent = `${i + 1} / ${screens.length}`;
      if (prev) prev.disabled = i === 0;
      if (next) next.disabled = i === screens.length - 1;
    }
    if (hud && opts.debug) {
      const arc = PITCH_RADIUS * L.k * theta;
      const expect = ((-arc % L.tile) + L.tile) % L.tile;
      let err = Math.abs(expect - stripOffset);
      err = Math.min(err, L.tile - err);
      hud.textContent =
        `p      ${p.toFixed(4)}\ns      ${s.toFixed(1)} px\nθ      ${((theta * 180) / Math.PI).toFixed(1)}°\n` +
        `|s−rθ|  ${Math.abs(s - L.dir * arc).toFixed(3)} px\nbelt   ${err.toFixed(3)} px off\nk      ${L.k.toFixed(2)} px/mm`;
    }
    (window as any).__drive = { p, s, theta, stripOffset, layout: L, k: kinematics(L, p), frames: frames.length };
  }

  let first = true;
  function settle(i: number) {
    screens.forEach((s, k) => {
      const hidden = k !== i;
      s.inert = hidden;
      if (hidden) s.setAttribute('aria-hidden', 'true');
      else s.removeAttribute('aria-hidden');
    });
    if (document.activeElement && screens.some((s, k) => k !== i && s.contains(document.activeElement))) {
      screens[i].querySelector<HTMLElement>('h1, h2')?.focus({ preventScroll: true });
    }
    const url = i === 0 ? location.pathname + location.search : `${location.pathname}${location.search}#s${i + 1}`;
    if (location.href !== new URL(url, location.href).href) history.replaceState(null, '', url);
    if (announce && !first) {
      const title = screens[i].querySelector('h1, h2')?.textContent?.trim() ?? '';
      announce.textContent = `${(announce.dataset.template || '').replace('{n}', String(i + 1)).replace('{total}', String(screens.length))}: ${title}`;
    }
    first = false;
    (window as any).__settled = ((window as any).__settled || 0) + 1;
  }

  const engine = new MotionEngine({ sections: screens.length, reducedMotion: () => reduce.matches, onChange: render, onSettle: settle });
  layout();
  fit();
  document.fonts?.ready.then(() => fit());
  engine.jumpTo(SCREEN2_HASHES.includes(location.hash) ? 1 : 0);

  attachInput(engine, { stage: $('#stage'), belt: el.beltHit, pulley: el.pulleyHit }, () => L);
  tabs.forEach((t) => t.addEventListener('click', (e) => { e.preventDefault(); engine.goTo(Number(t.dataset.go)); }));
  prev?.addEventListener('click', () => engine.goTo(engine.active - 1));
  next?.addEventListener('click', () => engine.goTo(engine.active + 1));
  addEventListener('hashchange', () => engine.goTo(SCREEN2_HASHES.includes(location.hash) ? 1 : 0));

  let resizeRaf = 0;
  addEventListener('resize', () => {
    cancelAnimationFrame(resizeRaf);
    resizeRaf = requestAnimationFrame(() => { layout(); fit(); engine.refresh(); });
  });
  if (hud && opts.debug) hud.hidden = false;
  root.classList.add('drive-ready');
  (window as any).__engine = engine;
  return engine;
}
