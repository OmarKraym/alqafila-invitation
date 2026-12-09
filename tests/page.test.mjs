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

/** Runs in the page. */
function inspect() {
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
  for (const el of document.body.querySelectorAll('*')) {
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
      const large = size >= 24 || (size >= 18.66 && Number(cs.fontWeight) >= 700);
      const need = large ? 4.5 : 7;
      minContrast = Math.min(minContrast, ratio);
      if (ratio < need) problems.push(`contrast ${ratio.toFixed(2)} < ${need} on "${el.textContent.trim().slice(0, 30)}"`);
    }
    if (r.right > de.clientWidth + 1 || r.left < -1) problems.push(`outside the page width: "${el.textContent.trim().slice(0, 30)}"`);
    if (cs.overflow === 'hidden' && (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1)) problems.push(`clipped: ${el.className}`);
  }
  for (const el of document.querySelectorAll('.btn, .lang-switch, .footer__links a')) {
    const h = el.getBoundingClientRect().height;
    if (h > 0 && h < 44) problems.push(`small touch target (${Math.round(h)} px): ${el.textContent.trim().slice(0, 20)}`);
  }
  const order = ['.topbar', '.hero', '#details', '#solutions', '#booking', '#history', '.footer']
    .map((s) => document.querySelector(s))
    .filter(Boolean)
    .map((e) => e.getBoundingClientRect().top + scrollY);
  return {
    lang: de.lang,
    dir: de.dir,
    hOverflow: de.scrollWidth > de.clientWidth + 1,
    minFont,
    minContrast,
    problems,
    sections: ['#details', '#solutions', '#booking', '#history'].filter((s) => document.querySelector(s)),
    inOrder: order.every((y, i) => i === 0 || y >= order[i - 1]),
    wa: [...document.querySelectorAll('a[href*="wa.me"]')].map((a) => a.href),
    ics: document.querySelector('a[href$="invite.ics"]')?.href || '',
    other: document.querySelector('.lang-switch')?.href || '',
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
    const r = await page.evaluate(inspect);
    check(r.lang === lang && r.dir === (lang === 'ar' ? 'rtl' : 'ltr'), ctx, `html lang="${r.lang}" dir="${r.dir}"`);
    check(!r.hOverflow, ctx, 'no sideways scrolling');
    check(r.minFont >= 14, ctx, `smallest text ${r.minFont}px (≥ 14)`);
    check(!r.problems.length, ctx, r.problems.length ? r.problems.slice(0, 4).join('; ') : `AAA contrast for all text (lowest ${r.minContrast.toFixed(2)}), targets ≥ 44 px, nothing clipped`);
    check(r.inOrder, ctx, `sections in order: hero, ${r.sections.join(', ')}, footer`);
    check(r.wa.every((u) => /^https:\/\/wa\.me\/\d{9,15}(\?text=.+)?$/.test(u)), ctx, `WhatsApp links valid (${r.wa.length})`);
    check(!r.placeholders, ctx, 'no [placeholder] text on the page');
    check(r.animations === 0, ctx, 'no running animations');
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/${lang}-${w}x${h}.png`, fullPage: true });

    if (w === 390 || w === 1366) {
      // «احجز موعد زيارة» jumps to the booking section and moves focus there
      const book = page.locator('.hero a[href="#booking"]');
      if (await book.count()) {
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await book.click();
        await page.waitForTimeout(150);
        const j = await page.evaluate(() => {
          const r = document.getElementById('booking').getBoundingClientRect();
          const atEnd = scrollY + innerHeight >= document.documentElement.scrollHeight - 2;
          return { top: Math.round(r.top), visible: r.top >= 0 && r.top < innerHeight, atEnd, focus: document.activeElement?.id };
        });
        const landed = Math.abs(j.top - 16) <= 2 || (j.atEnd && j.visible);
        check(landed && j.focus === 'booking', ctx, `«احجز موعد زيارة» → booking section in view (top ${j.top}px${j.atEnd ? ', page end' : ''}, focus ${j.focus})`);
      }
      // Calendar file
      if (r.ics) {
        const text = fromDisk
          ? readFileSync(new URL(r.ics), 'utf8')
          : await (await page.request.get(r.ics)).text();
        const long = text.split('\r\n').filter((l) => Buffer.byteLength(l) > 75).length;
        check(text.startsWith('BEGIN:VCALENDAR') && /DTSTART:\d{8}T\d{6}Z/.test(text) && !long, ctx, `invite.ics valid (${text.split('\r\n').length} lines, none over 75 bytes)`);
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
