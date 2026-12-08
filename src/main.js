/**
 * Small enhancements on top of the server-rendered page.
 * The page works without this file: links jump, native snapping aligns.
 */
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
