/**
 * Small enhancements on top of the server-rendered page.
 * The page works without this file: links jump, native snapping aligns.
 */
import './countdown.js';

const root = document.documentElement;
const screens = [...document.querySelectorAll('.screen')];
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

// 1. Browsers without dvh: size the screens from the real inner height.
if (!CSS.supports('height', '100dvh')) {
  root.classList.add('no-dvh');
  const setH = () => root.style.setProperty('--app-h', `${window.innerHeight}px`);
  setH();
  window.addEventListener('resize', setH, { passive: true });
}

// 2. If enlarged text makes a screen taller than the viewport, use
//    proximity snapping so nothing becomes unreachable.
function checkFit() {
  const vh = window.innerHeight;
  const tooTall = screens.some((s) => s.getBoundingClientRect().height > vh + 2);
  root.classList.toggle('snap-loose', tooTall);
}
const ro = new ResizeObserver(checkFit);
screens.forEach((s) => ro.observe(s));
window.addEventListener('resize', checkFit, { passive: true });

// 3. Keyboard: Page Up/Down, Space, arrows, Home/End scroll natively and snap.
// Screen controls: aligned scroll and focus moved to the new screen.
document.addEventListener('click', (e) => {
  const link = e.target.closest('a[data-nav]');
  if (!link) return;
  const target = document.getElementById(link.dataset.nav);
  if (!target) return;
  e.preventDefault();
  target.scrollIntoView({ behavior: reduceMotion.matches ? 'auto' : 'smooth', block: 'start' });
  history.replaceState(null, '', `#${target.id}`);
  const focusEl = target.querySelector('[tabindex="-1"], h1, h2') || target;
  if (!focusEl.hasAttribute('tabindex')) focusEl.setAttribute('tabindex', '-1');
  focusEl.focus({ preventScroll: true });
});

// 4. Mouse wheel: one notch or one trackpad gesture moves one whole screen.
//    Ctrl/⌘ + wheel (zoom) is left alone, and so is everything when a screen
//    has grown taller than the viewport (enlarged text).
let wheelLock = 0;
window.addEventListener(
  'wheel',
  (e) => {
    if (e.ctrlKey || e.metaKey || root.classList.contains('snap-loose')) return;
    if (Math.abs(e.deltaY) < Math.abs(e.deltaX) || Math.abs(e.deltaY) < 4) return;
    e.preventDefault();
    const now = performance.now();
    if (now < wheelLock) {
      wheelLock = now + 220; // keep absorbing one gesture's inertia
      return;
    }
    wheelLock = now + 650;
    const current = Math.round(window.scrollY / window.innerHeight);
    const next = Math.min(screens.length - 1, Math.max(0, current + (e.deltaY > 0 ? 1 : -1)));
    screens[next].scrollIntoView({ behavior: reduceMotion.matches ? 'auto' : 'smooth', block: 'start' });
  },
  { passive: false }
);

// 5. Touch: a quick swipe always lands on the next/previous screen.
//    Native snapping does the move; this only finishes it when a short flick
//    snaps back. Off while zoomed in or when a screen grew taller than the viewport.
let touch = null;
const settle = (cb) => {
  let t = 0;
  const done = () => {
    clearTimeout(t);
    window.removeEventListener('scrollend', done);
    cb();
  };
  window.addEventListener('scrollend', done);
  t = setTimeout(done, 700);
};
window.addEventListener(
  'touchstart',
  (e) => {
    touch = e.touches.length === 1
      ? { y: e.touches[0].clientY, t: performance.now(), from: Math.round(window.scrollY / window.innerHeight) }
      : null;
  },
  { passive: true }
);
window.addEventListener(
  'touchend',
  (e) => {
    const t = touch;
    touch = null;
    if (!t || root.classList.contains('snap-loose') || (window.visualViewport && window.visualViewport.scale > 1.01)) return;
    const dy = t.y - e.changedTouches[0].clientY;
    if (Math.abs(dy) < 40 || performance.now() - t.t > 800) return;
    const target = Math.min(screens.length - 1, Math.max(0, t.from + (dy > 0 ? 1 : -1)));
    if (target === t.from) return;
    settle(() => {
      if (Math.round(window.scrollY / window.innerHeight) !== target)
        screens[target].scrollIntoView({ behavior: reduceMotion.matches ? 'auto' : 'smooth', block: 'start' });
    });
  },
  { passive: true }
);

// 6. Desktop: the bearing tilts a few degrees toward the pointer.
const bearing = document.querySelector('.bearing');
if (bearing && window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
  let frame = 0;
  window.addEventListener('pointermove', (e) => {
    if (reduceMotion.matches || frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      const r = bearing.getBoundingClientRect();
      if (r.bottom < 0 || r.top > window.innerHeight) return;
      const dx = Math.max(-1, Math.min(1, (e.clientX - (r.left + r.width / 2)) / (window.innerWidth / 2)));
      const dy = Math.max(-1, Math.min(1, (e.clientY - (r.top + r.height / 2)) / (window.innerHeight / 2)));
      bearing.style.setProperty('--tilt-y', `${(dx * 6).toFixed(2)}deg`);
      bearing.style.setProperty('--tilt-x', `${(-dy * 4).toFixed(2)}deg`);
    });
  }, { passive: true });
  document.documentElement.addEventListener('pointerleave', () => {
    bearing.style.setProperty('--tilt-y', '0deg');
    bearing.style.setProperty('--tilt-x', '0deg');
  });
}
