/**
 * Countdown to the exhibition start.
 * Plain script with no imports or exports, so it runs both inside main.js
 * and as an inline script in the control panel's preview.
 *
 * Markup (rendered by src/render/page.js):
 *   <div data-countdown data-start="ISO" data-end="ISO" hidden> … [data-unit=d|h|m|s] … [data-open] </div>
 * Before start: shows days, hours, minutes, seconds.
 * During the exhibition: shows the "open now" line.
 * After the end: stays hidden.
 */
(function () {
  const pad = (n) => String(n).padStart(2, '0');
  // Change a digit tile; a short roll shows the change (CSS turns it off for reduced motion).
  function set(el, text) {
    if (el.textContent === text) return;
    const first = el.dataset.ready !== '1';
    el.textContent = text;
    el.dataset.ready = '1';
    if (first) return;
    el.classList.remove('roll');
    void el.offsetWidth;
    el.classList.add('roll');
  }

  function startCountdown(box) {
    const start = Date.parse(box.dataset.start);
    const end = Date.parse(box.dataset.end);
    if (Number.isNaN(start)) return;
    const units = {};
    box.querySelectorAll('[data-unit]').forEach((el) => (units[el.dataset.unit] = el));
    const tiles = box.querySelector('[data-tiles]');
    const open = box.querySelector('[data-open]');
    const label = box.dataset.label || '';
    let lastMinute = -1;
    let timer = 0;

    function tick() {
      const now = Date.now();
      if (now >= start && now < end) {
        box.hidden = false;
        tiles.hidden = true;
        open.hidden = false;
        box.setAttribute('aria-label', open.textContent.trim());
        timer = setTimeout(tick, Math.min(60000, end - now + 50));
        return;
      }
      if (now >= end || Number.isNaN(end) && now >= start) {
        box.hidden = true;
        return;
      }
      const left = Math.floor((start - now) / 1000);
      const d = Math.floor(left / 86400);
      const h = Math.floor((left % 86400) / 3600);
      const m = Math.floor((left % 3600) / 60);
      const s = left % 60;
      set(units.d, pad(d));
      set(units.h, pad(h));
      set(units.m, pad(m));
      set(units.s, pad(s));
      if (m !== lastMinute) {
        // Screen readers get a calm label that changes once a minute.
        lastMinute = m;
        box.setAttribute('aria-label', `${label} ${d}:${pad(h)}:${pad(m)}`);
      }
      tiles.hidden = false;
      open.hidden = true;
      box.hidden = false;
      timer = setTimeout(tick, 1000 - (now % 1000) + 5);
    }

    document.addEventListener('visibilitychange', () => {
      clearTimeout(timer);
      if (!document.hidden) tick();
    });
    tick();
  }

  document.querySelectorAll('[data-countdown]').forEach(startCountdown);
})();
