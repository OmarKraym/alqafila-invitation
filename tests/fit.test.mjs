/**
 * Screen-fit acceptance test (spec §7).
 *
 *   npm run build:test        # builds the "longest" fixture into dist-test/
 *   npm run test:fit          # serves dist-test/ and runs every check
 *
 * Options (env): BASE_URL to test a running server instead,
 *                SHOTS=dir to save screenshots, CHROME=path to the browser.
 */
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import { mkdirSync } from 'node:fs';

const SIZES = [
  { w: 320, h: 568, mobile: true },
  { w: 390, h: 844, mobile: true },
  { w: 844, h: 390, mobile: true },
  { w: 768, h: 1024, mobile: true },
  { w: 1366, h: 768, mobile: false },
  { w: 1920, h: 1080, mobile: false },
];
const SWEEP = [[320, 568], [360, 640], [390, 844], [412, 915], [600, 960], [768, 1024], [844, 390], [932, 430], [1024, 768], [1280, 720], [1366, 768], [1440, 900], [1920, 1080], [2560, 1440], [1366, 768], [320, 568]];
// The listed sizes are taken as the visible viewport WITH browser bars showing
// (the smallest case). Bars hiding makes the viewport taller by about this much.
const toolbarDelta = (s) => (s.w > s.h ? 50 : 80);

const SHOTS = process.env.SHOTS;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

let server;
let base = process.env.BASE_URL;
if (!base) {
  server = await preview({ preview: { port: 4179, strictPort: false }, build: { outDir: process.env.OUT_DIR || 'dist-test' } });
  base = server.resolvedUrls.local[0];
}
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });

const results = [];
const fail = (ctx, msg) => results.push({ ok: false, ctx, msg });
const pass = (ctx, msg) => results.push({ ok: true, ctx, msg });

/** Runs inside the page: geometry checks for one screen. */
function inspectScreen(id) {
  const vh = window.innerHeight;
  const vw = document.documentElement.clientWidth;
  const sec = document.getElementById(id);
  const sr = sec.getBoundingClientRect();
  const problems = [];
  const blocks = id === 'invitation'
    ? ['.invite__brand', '.invite__text', '.bearing', '.plate', '.screen__actions']
    : ['.history__head', '.anchor', '.timeline', '.screen__actions'];
  const rects = blocks
    .map((sel) => [sel, sec.querySelector(sel)])
    .filter(([, el]) => el)
    .map(([sel, el]) => [sel, el.getBoundingClientRect()]);
  // Overlap between the main blocks
  for (let i = 0; i < rects.length; i++)
    for (let j = i + 1; j < rects.length; j++) {
      const [a, ra] = rects[i];
      const [b, rb] = rects[j];
      const ix = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left);
      const iy = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
      if (ix > 1 && iy > 1) problems.push(`overlap ${a} × ${b} (${ix.toFixed(0)}×${iy.toFixed(0)})`);
    }
  // Every text-bearing element inside the section and the viewport, not clipped
  const textEls = [...sec.querySelectorAll('h1,h2,p,span,strong,dt,dd,bdi,a,img,li')].filter((el) => {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  });
  let minFont = Infinity;
  for (const el of textEls) {
    const r = el.getBoundingClientRect();
    const out = r.top < sr.top - 1 || r.bottom > sr.bottom + 1 || r.left < -1 || r.right > vw + 1;
    if (out) problems.push(`outside screen: <${el.tagName.toLowerCase()} class="${el.className}"> ${Math.round(r.top)}..${Math.round(r.bottom)} / ${Math.round(r.left)}..${Math.round(r.right)}`);
    const cs = getComputedStyle(el);
    if (el.childNodes.length && [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) {
      minFont = Math.min(minFont, parseFloat(cs.fontSize));
    }
    if (cs.overflow !== 'visible' || cs.overflowX !== 'visible' || cs.overflowY !== 'visible') {
      if (el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1)
        problems.push(`clipped or scrolls inside: ${el.className}`);
    }
  }
  // Text must stay inside its own plate cell
  for (const cell of sec.querySelectorAll('.plate__item')) {
    const cr = cell.getBoundingClientRect();
    for (const t of cell.querySelectorAll('dt, dd, bdi, .bi > span, a')) {
      const r = t.getBoundingClientRect();
      if (r.left < cr.left - 1 || r.right > cr.right + 1) problems.push(`text leaves its cell: ${cell.className.split(' ')[1]}`);
    }
  }
  // Containers that clip (the plate) must not hide content; nothing may scroll inside.
  for (const el of sec.querySelectorAll('*')) {
    const cs = getComputedStyle(el);
    if (['auto', 'scroll'].includes(cs.overflowY) || ['auto', 'scroll'].includes(cs.overflowX))
      problems.push(`internal scroll area: ${el.className}`);
    if (cs.overflow === 'hidden' && (el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1))
      problems.push(`hidden overflow: ${el.className}`);
  }
  return {
    secTop: sr.top, secH: sr.height, vh, minFont,
    problems,
    blocks: Object.fromEntries(rects.map(([s, r]) => [s, [Math.round(r.top), Math.round(r.bottom)]])),
  };
}

function inspectPage() {
  const de = document.documentElement;
  return {
    vh: window.innerHeight,
    vw: de.clientWidth,
    scrollH: de.scrollHeight,
    scrollW: de.scrollWidth,
    screens: [...document.querySelectorAll('.screen')].map((s) => s.getBoundingClientRect().height),
    snap: getComputedStyle(de).scrollSnapType,
    loose: de.classList.contains('snap-loose'),
  };
}

async function settle(page) {
  await page.waitForTimeout(150);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
}
async function waitScrollStop(page) {
  let last = -1;
  for (let i = 0; i < 40; i++) {
    const y = await page.evaluate(() => window.scrollY);
    if (y === last) return y;
    last = y;
    await page.waitForTimeout(80);
  }
  return last;
}

async function checkFit(page, ctx) {
  const pg = await page.evaluate(inspectPage);
  const two = 2 * pg.vh;
  if (Math.abs(pg.scrollH - two) > 2) fail(ctx, `page height ${pg.scrollH} ≠ 2×${pg.vh}`);
  else pass(ctx, `page = 2 viewports (${pg.scrollH})`);
  if (pg.scrollW > pg.vw + 1) fail(ctx, `horizontal overflow ${pg.scrollW} > ${pg.vw}`);
  pg.screens.forEach((h, i) => Math.abs(h - pg.vh) > 1 && fail(ctx, `screen ${i + 1} height ${h} ≠ ${pg.vh}`));
  for (const id of ['invitation', 'history']) {
    const r = await page.evaluate(inspectScreen, id);
    if (r.problems.length) fail(ctx, `${id}: ${r.problems.slice(0, 6).join('; ')}`);
    else pass(ctx, `${id}: fits, no overlap/clipping, min font ${r.minFont}px`);
    if (r.minFont < 12) fail(ctx, `${id}: font ${r.minFont}px < 12px`);
  }
  return pg;
}

for (const s of SIZES) {
  const ctxName = `${s.w}×${s.h}`;
  const context = await browser.newContext({ viewport: { width: s.w, height: s.h }, isMobile: s.mobile, hasTouch: s.mobile, deviceScaleFactor: 2 });
  const page = await context.newPage();
  await page.goto(base, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  await settle(page);

  await checkFit(page, ctxName);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${s.w}x${s.h}-1.png` });

  // Labeled control → screen 2 aligned, heading + milestones + return control visible
  await page.click('a[data-nav="history"]');
  let y = await waitScrollStop(page);
  if (Math.abs(y - s.h) > 2) fail(ctxName, `control: scrollY ${y} ≠ ${s.h}`);
  else pass(ctxName, 'control → screen 2 aligned');
  const vis = await page.evaluate(() => {
    const inView = (el) => { const r = el.getBoundingClientRect(); return r.top >= -1 && r.bottom <= innerHeight + 1; };
    const els = [document.querySelector('#history-title'), ...document.querySelectorAll('.milestone'), document.querySelector('a[data-nav="invitation"]')];
    return { all: els.every(inView), focus: document.activeElement?.id };
  });
  if (!vis.all) fail(ctxName, 'screen 2: heading/milestones/return not all visible');
  else pass(ctxName, `screen 2: heading, milestones, return control visible (focus → ${vis.focus})`);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${s.w}x${s.h}-2.png` });

  await page.click('a[data-nav="invitation"]');
  y = await waitScrollStop(page);
  if (Math.abs(y) > 2) fail(ctxName, `return control: scrollY ${y}`);
  else pass(ctxName, 'return control → screen 1');

  // Keyboard
  await page.keyboard.press('PageDown');
  y = await waitScrollStop(page);
  if (Math.abs(y - s.h) > 2) fail(ctxName, `PageDown: scrollY ${y}`);
  else pass(ctxName, 'PageDown snaps to screen 2');
  await page.keyboard.press('ArrowUp');
  y = await waitScrollStop(page);
  if (Math.abs(y) > 2) fail(ctxName, `ArrowUp: scrollY ${y}`);
  else pass(ctxName, 'ArrowUp snaps back to screen 1');

  // Swipe (touch) or wheel
  if (s.mobile) {
    // A real finger flick: touchStart, quick moves, touchEnd.
    const cdp = await context.newCDPSession(page);
    const flick = async (fromFrac, toFrac) => {
      const x = Math.round(s.w / 2);
      const y0 = Math.round(s.h * fromFrac), y1 = Math.round(s.h * toFrac);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: y0 }] });
      for (let i = 1; i <= 8; i++) {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y0 + ((y1 - y0) * i) / 8 }] });
        await page.waitForTimeout(12);
      }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    };
    await page.waitForTimeout(500); // let the previous scroll settle
    await flick(0.75, 0.4);
    y = await waitScrollStop(page);
    if (Math.abs(y - s.h) > 2) fail(ctxName, `swipe up: scrollY ${y}`);
    else pass(ctxName, 'one swipe → screen 2 aligned');
    await page.waitForTimeout(700);
    await flick(0.3, 0.65);
    y = await waitScrollStop(page);
    if (Math.abs(y) > 2) fail(ctxName, `swipe down: scrollY ${y}`);
    else pass(ctxName, 'one swipe back → screen 1 aligned');
  } else {
    await page.mouse.move(s.w / 2, s.h / 2);
    await page.mouse.wheel(0, 120);
    y = await waitScrollStop(page);
    if (Math.abs(y - s.h) > 2) fail(ctxName, `wheel: scrollY ${y}`);
    else pass(ctxName, 'one wheel step → screen 2 aligned');
    await page.waitForTimeout(700);
    await page.mouse.wheel(0, -120);
    y = await waitScrollStop(page);
    if (Math.abs(y) > 2) fail(ctxName, `wheel back: scrollY ${y}`);
    else pass(ctxName, 'wheel back → screen 1');
  }

  // Mobile browser bars appear (shorter viewport) and disappear again
  if (s.mobile) {
    const tall = s.h + toolbarDelta(s);
    await page.setViewportSize({ width: s.w, height: tall });
    await settle(page);
    await checkFit(page, `${ctxName} bars hidden (${tall})`);
    await page.setViewportSize({ width: s.w, height: s.h });
    await settle(page);
    await checkFit(page, `${ctxName} bars shown again`);
  }

  // Text enlarged to 160%: screens may grow, every word stays reachable
  await page.evaluate(() => (document.documentElement.style.fontSize = '160%'));
  await settle(page);
  const z = await page.evaluate(() => {
    const de = document.documentElement;
    const clipped = [...document.querySelectorAll('.screen *')].filter((el) => {
      const cs = getComputedStyle(el);
      return cs.overflow === 'hidden' && el.scrollHeight > el.clientHeight + 1;
    }).length;
    return { hOverflow: de.scrollWidth > de.clientWidth + 1, clipped, loose: de.classList.contains('snap-loose'), scrollH: de.scrollHeight, vh: innerHeight };
  });
  if (z.hOverflow || z.clipped) fail(ctxName, `text 160%: hOverflow=${z.hOverflow} clipped=${z.clipped}`);
  else pass(ctxName, `text 160%: no clipping; page ${z.scrollH}px${z.loose ? ', snapping loosened' : ''}`);
  if (z.scrollH > 2 * z.vh + 2 && !z.loose) fail(ctxName, 'text 160%: grew but snapping not loosened');
  await page.evaluate(() => (document.documentElement.style.fontSize = ''));

  // Reduced motion: control jumps without animation
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.evaluate(() => scrollTo(0, 0));
  await page.click('a[data-nav="history"]');
  await page.waitForTimeout(60);
  y = await page.evaluate(() => scrollY);
  if (Math.abs(y - s.h) > 2) fail(ctxName, `reduced motion: scrollY ${y} after 60ms`);
  else pass(ctxName, 'reduced motion: instant jump');
  await context.close();
}

// Live resize sweep through many sizes in one page
{
  const context = await browser.newContext({ viewport: { width: 320, height: 568 } });
  const page = await context.newPage();
  await page.goto(base, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  for (const [w, h] of SWEEP) {
    await page.setViewportSize({ width: w, height: h });
    await settle(page);
    await checkFit(page, `resize → ${w}×${h}`);
  }
  await context.close();
}

await browser.close();
if (server) await new Promise((r) => server.httpServer.close(r));

const bad = results.filter((r) => !r.ok);
for (const r of results) console.log(`${r.ok ? 'PASS' : 'FAIL'}  [${r.ctx}] ${r.msg}`);
console.log(`\n${results.length - bad.length} passed, ${bad.length} failed`);
process.exit(bad.length ? 1 : 0);
