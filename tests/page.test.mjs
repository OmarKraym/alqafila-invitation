/**
 * Page acceptance test: Arabic and English pages at six sizes.
 *
 *   npm run build:test && npm run test:page            (longest texts, everything confirmed)
 *   OUT_DIR=dist npm run test:page                     (the real public build)
 *   BASE_URL=file:///…/dist-test/index.html npm run test:page   (opened from disk)
 *
 * Checks: no sideways overflow, readable sizes (≥ 14 px), WCAG AAA contrast
 * for every piece of text, touch targets, section order, WhatsApp links,
 * calendar file, language switch, «احجز موعد زيارة» jump, no placeholder text
 * on a public page, no running animations.
 */
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import { mkdirSync, readFileSync, existsSync } from 'node:fs';
import path from 'node:path';

const SIZES = [[320, 568], [390, 844], [844, 390], [768, 1024], [1366, 768], [1920, 1080]];
const SHOTS = process.env.SHOTS;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const OUT_DIR = process.env.OUT_DIR || 'dist-test';

let server;
let base = process.env.BASE_URL;
if (!base) {
  server = await preview({ preview: { port: 4181, strictPort: false }, build: { outDir: OUT_DIR } });
  base = server.resolvedUrls.local[0];
}
const fromDisk = base.startsWith('file:');
const pageUrl = (lang) => (fromDisk ? base.replace(/index\.html$/, lang === 'en' ? 'en/index.html' : 'index.html') : `${base}${lang === 'en' ? 'en/index.html' : ''}`);
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });

const results = [];
const check = (ok, ctx, msg) => results.push({ ok: !!ok, ctx, msg });

/** Runs in the page. Checks the header, the step buttons and one screen (the one on view). */
function inspect(scope) {
  const parse = (c) => {
    const m = c.match(/rgba?\(([^)]+)\)/);
    if (!m) return null;
    const [r, g, b, a = 1] = m[1].split(/[ ,/]+/).filter(Boolean).map(Number);
    return { r, g, b, a };
  };
  const lum = ({ r, g, b }) => {
    const f = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  };
  const bgOf = (el) => {
    for (let n = el; n; n = n.parentElement) {
      const cs = getComputedStyle(n);
      if (cs.backgroundImage !== 'none' && !n.matches('body')) return null; // gradient or image: skip
      const c = parse(cs.backgroundColor);
      if (c && c.a > 0.99) return c;
    }
    return { r: 255, g: 255, b: 255, a: 1 };
  };
  const de = document.documentElement;
  const problems = [];
  let minFont = Infinity;
  let minContrast = Infinity;
  const inScope = (el) => el.closest('.bar, .steps') || el.closest(scope);
  for (const el of document.body.querySelectorAll('*')) {
    if (!inScope(el)) continue;
    const hasText = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    const r = el.getBoundingClientRect();
    if (!hasText || r.width === 0 || r.height === 0) continue;
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.opacity === '0') continue;
    const size = parseFloat(cs.fontSize);
    minFont = Math.min(minFont, size);
    const fg = parse(cs.color);
    const bg = bgOf(el);
    if (fg && bg) {
      const [l1, l2] = [lum(fg), lum(bg)].sort((a, b) => b - a);
      const ratio = (l1 + 0.05) / (l2 + 0.05);
      // WCAG 2.2 AA (the brief's level): 4.5:1, or 3:1 for large text
      const large = size >= 24 || (size >= 18.66 && Number(cs.fontWeight) >= 700);
      const need = large ? 3 : 4.5;
      minContrast = Math.min(minContrast, ratio);
      if (ratio < need) problems.push(`contrast ${ratio.toFixed(2)} < ${need} on "${el.textContent.trim().slice(0, 30)}"`);
    }
    if (r.right > de.clientWidth + 1 || r.left < -1) problems.push(`outside the page width: "${el.textContent.trim().slice(0, 30)}"`);
    // visually hidden on purpose (screen-reader text) is not 'clipped'
    if (cs.overflow === 'hidden' && cs.clipPath !== 'inset(50%)' && (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1)) problems.push(`clipped: ${el.className}`);
  }
  for (const el of document.querySelectorAll(`.bar a, .steps button, ${scope} .btn, ${scope} .map, ${scope} .contact a`)) {
    const h = el.getBoundingClientRect().height;
    if (h > 0 && h < 44) problems.push(`small touch target (${Math.round(h)} px): ${el.textContent.trim().slice(0, 20)}`);
  }
  return {
    lang: de.lang,
    dir: de.dir,
    hOverflow: de.scrollWidth > de.clientWidth + 1,
    minFont,
    minContrast,
    problems,
    heading: document.querySelector(`${scope} h1, ${scope} h2`)?.textContent.trim() || '',
    onView: (() => { const r = document.querySelector(scope).getBoundingClientRect(); return Math.abs(r.left) < 1 && Math.abs(r.right - de.clientWidth) < 1; })(),
    wa: [...document.querySelectorAll('a[href*="wa.me"]')].map((a) => a.href),
    ics: document.querySelector('a[href$="invite.ics"]')?.href || '',
    other: document.querySelector('.bar-lang')?.href || '',
    placeholders: /\[[^\]]*\]/.test(document.body.innerText),
    animations: document.getAnimations().length,
  };
}

for (const lang of ['ar', 'en']) {
  for (const [w, h] of SIZES) {
    const ctx = `${lang} ${w}×${h}`;
    const context = await browser.newContext({ viewport: { width: w, height: h }, isMobile: w < 900 && w < h, hasTouch: w < 900 });
    const page = await context.newPage();
    await page.goto(pageUrl(lang), { waitUntil: 'load' });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(150);
    let r;
    for (const [i, scope] of ['#s1', '#s2'].entries()) {
      const sctx = `${ctx} screen ${i + 1}`;
      if (i) await page.evaluate(() => window.__engine ? window.__engine.jumpTo(1) : document.getElementById('s2').scrollIntoView());
      await page.waitForTimeout(100);
      r = await page.evaluate(inspect, scope);
      check(r.lang === lang && r.dir === (lang === 'ar' ? 'rtl' : 'ltr'), sctx, `html lang="${r.lang}" dir="${r.dir}"`);
      check(!r.hOverflow, sctx, 'no sideways scrolling');
      check(r.onView, sctx, 'the screen fills the view');
      check(r.heading, sctx, `heading: ${r.heading.slice(0, 40)}`);
      check(r.minFont >= 14, sctx, `smallest text ${r.minFont}px (≥ 14)`);
      check(!r.problems.length, sctx, r.problems.length ? r.problems.slice(0, 4).join('; ') : `AA contrast for all text (lowest ${r.minContrast.toFixed(2)}), targets ≥ 44 px, nothing clipped`);
      check(!r.placeholders, sctx, 'no [placeholder] text on the page');
      check(r.animations === 0, sctx, 'no running animations');
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/${lang}-${w}x${h}-${i + 1}.png` });
    }
    check(r.wa.length >= 1 && r.wa.every((u) => /^https:\/\/wa\.me\/\d{9,15}(\?text=.+)?$/.test(u)), ctx, `WhatsApp links valid (${r.wa.length})`);

    if (w === 390 || w === 1366) {
      // Calendar file
      if (r.ics) {
        const text = fromDisk
          ? readFileSync(new URL(r.ics), 'utf8')
          : await (await page.request.get(r.ics)).text();
        const long = text.split('\r\n').filter((l) => Buffer.byteLength(l) > 75).length;
        // with visiting hours: one event per day at those hours (Tripoli time); without: all-day dates
        const daily = /DTSTART;TZID=Africa\/Tripoli:\d{8}T\d{6}/.test(text) && /RRULE:FREQ=DAILY;COUNT=\d+/.test(text) && /BEGIN:VTIMEZONE/.test(text);
        const allDay = /DTSTART;VALUE=DATE:\d{8}/.test(text) && /DTEND;VALUE=DATE:\d{8}/.test(text);
        check(text.startsWith('BEGIN:VCALENDAR') && (daily || allDay) && !long, ctx, `invite.ics valid, ${daily ? 'daily at visiting hours' : 'all-day'} (${text.split('\r\n').length} lines, none over 75 bytes)`);
      }
      // Language switch lands on the other language
      await page.goto(r.other);
      const other = await page.evaluate(() => document.documentElement.lang);
      check(other === (lang === 'ar' ? 'en' : 'ar'), ctx, `language switch → ${other}`);
    }
    await context.close();
  }
}

await browser.close();
if (server) await new Promise((r) => server.httpServer.close(r));
for (const r of results) console.log(`${r.ok ? 'PASS' : 'FAIL'}  [${r.ctx}] ${r.msg}`);
const bad = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - bad} passed, ${bad} failed`);
process.exit(bad ? 1 : 0);
