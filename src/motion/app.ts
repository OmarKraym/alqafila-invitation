/**
 * Wires the drive to a page that has the two-screen markup
 * (src/render/page.js, or prototype/index.html):
 *   #stage > #track > #s1, #s2     .bar-tab[data-go]   #prev #next #count #announce
 *   #drive with .pulley .ring .ring-clip .strip .strip-clip .drive-light
 *          .drive-shadow .belt-shadow .pulley-hit .belt-hit
 * Language and direction come from <html lang dir>.
 */
import { MotionEngine } from './engine';
import { attachInput } from './input';
import { computeLayout, contentInsets, placeDrive, renderDrive, kinematics, PITCH_RADIUS, type Layout, type DriveElements } from './drive';
import pulleyFull from './assets/pulley.webp';
import pulleyHalf from './assets/pulley-half.webp';
import ringFull from './assets/belt-ring.webp';
import ringHalf from './assets/belt-ring-half.webp';
import stripUrl from './assets/belt-strip.webp';
import assetMeta from './assets/drive-assets.json';

const SCREEN2_HASHES = ['#s2', '#history'];

export function startDriveApp(opts: { debug?: boolean } = {}) {
  const root = document.documentElement;
  const dir: 1 | -1 = root.dir === 'rtl' ? -1 : 1;
  const $ = <T extends HTMLElement>(s: string) => document.querySelector(s) as T;

  const el: DriveElements = {
    root: $('#drive'),
    pulley: $('.pulley'), ring: $('.ring'), ringClip: $('.ring-clip'),
    strip: $('.strip'), stripClip: $('.strip-clip'), light: $('.drive-light'),
    shadow: $('.drive-shadow'), beltShadow: $('.belt-shadow'),
    pulleyHit: $('.pulley-hit'), beltHit: $('.belt-hit'),
  };
  const full = assetMeta.squarePx, half = Math.floor(full / 2);
  const pul = el.pulley as HTMLImageElement, ring = el.ring as HTMLImageElement;
  pul.srcset = `${pulleyHalf} ${half}w, ${pulleyFull} ${full}w`;
  pul.src = pulleyFull;
  ring.srcset = `${ringHalf} ${half}w, ${ringFull} ${full}w`;
  ring.src = ringFull;
  el.strip.style.backgroundImage = `url(${stripUrl})`;

  const track = $('#track');
  const screens = [$('#s1'), $('#s2')];
  const tabs = [...document.querySelectorAll<HTMLAnchorElement>('.bar-tab')];
  const prev = $<HTMLButtonElement>('#prev');
  const next = $<HTMLButtonElement>('#next');
  const count = $('#count');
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
    root.style.setProperty('--belt-band', `${H - parseFloat(el.stripClip.style.top)}px`);
    root.dataset.drive = ins.mode;
    const sizes = `${Math.round(parseFloat(el.pulley.style.width))}px`;
    pul.sizes = sizes;
    ring.sizes = sizes;
  }

  let shown = -1;
  function render(p: number) {
    const { s, theta, stripOffset } = renderDrive(el, L, p);
    track.style.transform = `translate3d(${-L.dir * s}px,0,0)`;
    const i = Math.round(Math.min(screens.length - 1, Math.max(0, p)));
    if (i !== shown) {
      shown = i;
      tabs.forEach((t, k) => (k === i ? t.setAttribute('aria-current', 'true') : t.removeAttribute('aria-current')));
      count.textContent = `${i + 1} / ${screens.length}`;
      prev.disabled = i === 0;
      next.disabled = i === screens.length - 1;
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
    (window as any).__drive = { p, s, theta, stripOffset, layout: L, k: kinematics(L, p) };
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
  engine.jumpTo(SCREEN2_HASHES.includes(location.hash) ? 1 : 0);

  attachInput(engine, { stage: $('#stage'), belt: el.beltHit, pulley: el.pulleyHit }, () => L);
  tabs.forEach((t) => t.addEventListener('click', (e) => { e.preventDefault(); engine.goTo(Number(t.dataset.go)); }));
  prev.addEventListener('click', () => engine.goTo(engine.active - 1));
  next.addEventListener('click', () => engine.goTo(engine.active + 1));
  addEventListener('hashchange', () => engine.goTo(SCREEN2_HASHES.includes(location.hash) ? 1 : 0));

  let resizeRaf = 0;
  addEventListener('resize', () => {
    cancelAnimationFrame(resizeRaf);
    resizeRaf = requestAnimationFrame(() => { layout(); engine.refresh(); });
  });
  if (hud && opts.debug) hud.hidden = false;
  root.classList.add('drive-ready');
  (window as any).__engine = engine;
  return engine;
}
