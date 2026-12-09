import './proto.css';
import { MotionEngine } from '../src/motion/engine';
import { attachInput } from '../src/motion/input';
import { computeLayout, contentInsets, placeDrive, renderDrive, kinematics, PITCH_RADIUS, type Layout, type DriveElements } from '../src/motion/drive';
import pulleyFull from '../src/motion/assets/pulley.webp';
import pulleyHalf from '../src/motion/assets/pulley-half.webp';
import ringFull from '../src/motion/assets/belt-ring.webp';
import ringHalf from '../src/motion/assets/belt-ring-half.webp';
import assetMeta from '../src/motion/assets/drive-assets.json';
import stripUrl from '../src/motion/assets/belt-strip.webp';

const params = new URLSearchParams(location.search);
const lang: 'ar' | 'en' = params.get('lang') === 'en' ? 'en' : 'ar';
const dir: 1 | -1 = lang === 'en' ? 1 : -1;
const debug = params.has('debug');

/* ------------------------------------------------------------ language */
const EN: Record<string, string> = {
  tab1: 'Invitation', tab2: 'Since 1994',
  s1kicker: 'You are invited to visit the Al-Qafila booth', s1title: 'Takamol EXPO',
  dates: 'Dates', datesV: '12–14 December 2026', venue: 'Venue', venueV: 'Tajoura',
  map: 'Venue on the map', booth: 'Hall and booth', boothV: 'Not confirmed yet',
  note1: 'Motion prototype only. Final text and design come in phase 04.',
  s2title: 'Serving industry since 1994', bio: 'Company profile: waiting for the approved text.',
  f1: 'Bearings', f2: 'Belts and power transmission', f3: 'Crusher spare parts', f4: 'Industrial equipment',
  brands: 'Brands: waiting for the confirmed list and logos.',
  prev: 'Previous', next: 'Next',
};
const root = document.documentElement;
root.lang = lang;
root.dir = lang === 'en' ? 'ltr' : 'rtl';
if (lang === 'en') {
  document.title = 'Mechanical motion prototype — Al-Qafila';
  document.querySelectorAll<HTMLElement>('[data-i18n]').forEach((el) => { el.textContent = EN[el.dataset.i18n!] ?? el.textContent; });
  document.querySelectorAll<HTMLElement>('[data-i18n-label]').forEach((el) => el.setAttribute('aria-label', EN[el.dataset.i18nLabel!]));
  document.querySelector('.bar-nav')!.setAttribute('aria-label', 'Sections');
}
const langLink = document.getElementById('lang') as HTMLAnchorElement;
const other = new URLSearchParams(params);
other.set('lang', lang === 'en' ? 'ar' : 'en');
langLink.href = `?${other}`;
langLink.textContent = lang === 'en' ? 'العربية' : 'English';
langLink.lang = langLink.hreflang = lang === 'en' ? 'ar' : 'en';

/* ------------------------------------------------------------ elements */
const $ = <T extends HTMLElement>(s: string) => document.querySelector(s) as T;
const drive = $('#drive');
const el: DriveElements = {
  root: drive,
  pulley: $('.pulley'), ring: $('.ring'), ringClip: $('.ring-clip'),
  strip: $('.strip'), stripClip: $('.strip-clip'), light: $('.drive-light'),
  shadow: $('.drive-shadow'), beltShadow: $('.belt-shadow'),
  pulleyHit: $('.pulley-hit'), beltHit: $('.belt-hit'),
};
const full = assetMeta.squarePx, half = Math.floor(full / 2);
(el.pulley as HTMLImageElement).src = pulleyFull;
(el.pulley as HTMLImageElement).srcset = `${pulleyHalf} ${half}w, ${pulleyFull} ${full}w`;
(el.ring as HTMLImageElement).src = ringFull;
(el.ring as HTMLImageElement).srcset = `${ringHalf} ${half}w, ${ringFull} ${full}w`;
el.strip.style.backgroundImage = `url(${stripUrl})`;

const track = $('#track');
const screens = [$('#s1'), $('#s2')];
const tabs = [...document.querySelectorAll<HTMLButtonElement>('.bar-tab')];
const prev = $<HTMLButtonElement>('#prev');
const next = $<HTMLButtonElement>('#next');
const count = $('#count');
const hud = $('#hud');
const reduce = matchMedia('(prefers-reduced-motion: reduce)');

/* ------------------------------------------------------------ layout */
let L: Layout;
function layout() {
  const W = root.clientWidth, H = root.clientHeight;
  L = computeLayout(W, H, dir);
  placeDrive(el, L);
  const ins = contentInsets(L);
  root.style.setProperty('--inset-left', `${ins.left}px`);
  root.style.setProperty('--inset-bottom', `${ins.bottom}px`);
  const beltTop = parseFloat(el.stripClip.style.top);
  root.style.setProperty('--belt-band', `${H - beltTop}px`);
  const sizes = `${Math.round(parseFloat(el.pulley.style.width))}px`;
  (el.pulley as HTMLImageElement).sizes = sizes;
  (el.ring as HTMLImageElement).sizes = sizes;
}

/* ------------------------------------------------------------ render: one state → every view */
function render(p: number) {
  const { s, theta, stripOffset } = renderDrive(el, L, p);
  track.style.transform = `translate3d(${-L.dir * s}px,0,0)`;
  const i = Math.round(Math.min(1, Math.max(0, p)));
  tabs.forEach((t, k) => t.setAttribute('aria-current', String(k === i)));
  count.textContent = `${i + 1} / 2`;
  prev.disabled = i === 0;
  next.disabled = i === 1;
  if (debug) {
    // invariant from what is actually on screen: belt travel = pitch-radius arc
    const arc = PITCH_RADIUS * L.k * theta; // px along the belt
    const expect = (((-arc) % L.tile) + L.tile) % L.tile;
    let err = Math.abs(expect - stripOffset);
    err = Math.min(err, L.tile - err);
    hud.textContent =
      `p      ${p.toFixed(4)}\ns      ${s.toFixed(1)} px\nθ      ${(theta * 180 / Math.PI).toFixed(1)}°\n` +
      `r·k·θ  ${(L.dir * arc).toFixed(1)} px\n|s−rθ|  ${Math.abs(s - L.dir * arc).toFixed(3)} px\nbelt   ${err.toFixed(3)} px off\n` +
      `k      ${L.k.toFixed(2)} px/mm\nlang   ${lang} dir ${L.dir}`;
  }
  (window as any).__drive = { p, s, theta, stripOffset, layout: L, k: kinematics(L, p) };
}

function settle(i: number) {
  screens.forEach((s, k) => {
    const hidden = k !== i;
    s.inert = hidden;
    s.setAttribute('aria-hidden', String(hidden));
  });
  // if focus was on the screen that just left, move it to the one that arrived
  if (document.activeElement && screens[1 - i].contains(document.activeElement)) {
    screens[i].querySelector<HTMLElement>('h1, h2')?.focus({ preventScroll: true });
  }
  history.replaceState(null, '', i === 1 ? '#history' : location.pathname + location.search);
  (window as any).__settled = (window as any).__settled + 1 || 1;
}

const engine = new MotionEngine({ sections: 2, reducedMotion: () => reduce.matches, onChange: render, onSettle: settle });
layout();
engine.jumpTo(location.hash === '#history' ? 1 : 0);

attachInput(engine, { stage: $('#stage'), belt: el.beltHit, pulley: el.pulleyHit }, () => L);
tabs.forEach((t) => t.addEventListener('click', () => engine.goTo(Number(t.dataset.go))));
prev.addEventListener('click', () => engine.goTo(engine.active - 1));
next.addEventListener('click', () => engine.goTo(engine.active + 1));

let resizeRaf = 0;
addEventListener('resize', () => {
  cancelAnimationFrame(resizeRaf);
  resizeRaf = requestAnimationFrame(() => { layout(); engine.refresh(); });
});
if (debug) hud.hidden = false;
(window as any).__engine = engine;
