/**
 * Mechanical drive test: real gestures in Chrome on the Arabic and English pages.
 *
 *   npm run build && node tests/motion.test.mjs
 *   SHOTS=dir node tests/motion.test.mjs     (screenshots per size and language)
 *
 * Every check reads what is on screen (transforms, inert, focus), not only
 * the engine's numbers.
 */
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import { mkdirSync } from 'node:fs';

const SIZES = [[320, 568], [360, 640], [375, 667], [390, 844], [430, 932], [768, 1024], [1024, 768], [1366, 768], [1440, 900], [1920, 1080],
  [568, 320], [667, 375], [844, 390], [932, 430]];
const SHOTS = process.env.SHOTS;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

const server = await preview({ preview: { port: 4191, strictPort: false }, build: { outDir: process.env.OUT_DIR || 'dist' } });
const root = server.resolvedUrls.local[0];
const urlFor = (lang, hash = '') => `${root}${lang === 'en' ? 'en/' : ''}${hash}`;
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });

const results = [];
const check = (ok, ctx, msg) => results.push({ ok: !!ok, ctx, msg });
const near = (a, b, tol) => Math.abs(a - b) <= tol;

// count requestAnimationFrame calls, to prove nothing runs at rest
const RAF_COUNTER = () => {
  window.__raf = 0;
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (cb) => { window.__raf++; return raf(cb); };
};

async function open(w, h, lang, { reduced = false, hash = '' } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: true, reducedMotion: reduced ? 'reduce' : 'no-preference' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('response', (r) => r.status() >= 400 && !/favicon/.test(r.url()) && errors.push(`${r.status()} ${r.url()}`));
  page.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errors.push(m.text()));
  await page.addInitScript(RAF_COUNTER);
  await page.goto(urlFor(lang, hash));
  await page.waitForFunction(() => window.__drive && document.fonts.status === 'loaded');
  await page.waitForFunction(() => [...document.images].every((i) => i.complete), null, { timeout: 15000 }).catch(async (e) => {
    console.log('incomplete images:', await page.evaluate(() => [...document.images].filter((i) => !i.complete).map((i) => `${i.className} ${i.currentSrc} ${i.loading}`)));
    throw e;
  });
  const cdp = await ctx.newCDPSession(page);
  return { page, ctx, cdp, errors };
}

const settled = (page, target) => page.waitForFunction((t) => !window.__engine.moving && window.__engine.progress === t, target, { timeout: 4000 }).then(() => true, () => false);
const state = (page) => page.evaluate(() => ({ p: window.__engine.progress, moving: window.__engine.moving, W: window.__drive.layout.W }));

/** What is on screen right now: pulley angle, belt offset, content offset, all from computed styles. */
function measure() {
  const L = window.__drive.layout;
  const m = (el) => new DOMMatrix(getComputedStyle(el).transform);
  const RP = (24 * 8) / (2 * Math.PI);
  const PERIOD = (2 * Math.PI) / 24; // the pulley repeats every tooth
  const mod = (x, n) => ((x % n) + n) % n;
  const angDist = (a, b, n) => { const d = mod(a - b, n); return Math.min(d, n - d); };
  // the pulley on screen = the frame shown in full (z 1, opacity 1) turned by its own rotation
  const frames = [...document.querySelectorAll('.pulley-frame')];
  const step = PERIOD / frames.length;
  const ia = frames.findIndex((f) => f.style.zIndex === '1' && f.style.opacity === '1');
  const fa = frames[ia];
  const pa = m(fa);
  const ang = ia * step + Math.atan2(pa.m12, pa.m11);
  // the blended frame must show the same geometry
  const ib = frames.findIndex((f) => f.style.zIndex === '2');
  let blendErr = 0;
  if (ib >= 0 && Number(frames[ib].style.opacity) > 0) {
    const pb = m(frames[ib]);
    blendErr = angDist(ib * step + Math.atan2(pb.m12, pb.m11), ang, PERIOD);
  }
  const ring = m(document.querySelector('.ring'));
  const ringAng = Math.atan2(ring.m12, ring.m11);
  const strip = m(document.querySelector('.strip')).m41;
  const track = m(document.getElementById('track')).m41;
  const p = window.__engine.progress;
  const s = p * L.W;
  // belt on screen vs pulley on screen: (−r·k·θ) = strip offset, compared per tooth pitch
  const pitch = 8 * L.k;
  const beltErr = angDist(-RP * L.k * ang, strip, pitch);
  const angErr = angDist(ang, (L.dir * s) / (RP * L.k), PERIOD);
  return {
    beltErrPx: beltErr, angErrPx: angErr * RP * L.k, ringErr: angDist(ringAng, ang, PERIOD), blendErrPx: blendErr * RP * L.k,
    contentErrPx: Math.abs(track - -L.dir * s), det: pa.m11 * pa.m22 - pa.m12 * pa.m21,
  };
}
const invariantOk = (m) => m.beltErrPx < 0.5 && m.angErrPx < 0.5 && m.ringErr < 1e-4 && m.blendErrPx < 0.5 && m.contentErrPx < 0.5;

/* ------------------------------------------------------------ gestures */
async function touchDrag(cdp, page, x0, y0, dx, dy, { steps = 20, stepMs = 16, holdMs = 150, cancel = false } = {}) {
  const pt = (x, y) => [{ x, y, id: 1, radiusX: 4, radiusY: 4, force: 1 }];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt(x0, y0) });
  for (let i = 1; i <= steps; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pt(x0 + (dx * i) / steps, y0 + (dy * i) / steps) });
    if (stepMs) await page.waitForTimeout(stepMs);
  }
  if (holdMs) await page.waitForTimeout(holdMs);
  await cdp.send('Input.dispatchTouchEvent', { type: cancel ? 'touchCancel' : 'touchEnd', touchPoints: [] });
}
async function mouseDrag(page, x0, y0, dx, { steps = 25, stepMs = 16, holdMs = 150 } = {}) {
  await page.mouse.move(x0, y0);
  await page.mouse.down();
  for (let i = 1; i <= steps; i++) {
    await page.mouse.move(x0 + (dx * i) / steps, y0);
    if (stepMs) await page.waitForTimeout(stepMs);
  }
  if (holdMs) await page.waitForTimeout(holdMs);
  await page.mouse.up();
}
/** Turn the pulley by `deg` (screen degrees, + = clockwise) starting at `fromDeg`, finger at 0.4 × flange radius (always on screen). */
async function turnPulley(page, fromDeg, deg, { release = true, stepDeg = 4, stepMs = 12 } = {}) {
  const r = await page.locator('.pulley-hit').boundingBox();
  const cx = r.x + r.width / 2, cy = r.y + r.height / 2, R = (r.width / 2) * 0.4;
  const at = (a) => [cx + R * Math.cos((a * Math.PI) / 180), cy + R * Math.sin((a * Math.PI) / 180)];
  await page.mouse.move(...at(fromDeg));
  await page.mouse.down();
  const n = Math.ceil(Math.abs(deg) / stepDeg);
  for (let i = 1; i <= n; i++) {
    await page.mouse.move(...at(fromDeg + (deg * i) / n));
    await page.waitForTimeout(stepMs);
  }
  if (release) { await page.waitForTimeout(150); await page.mouse.up(); }
}

/* ------------------------------------------------------------ 1. layout at every size, both languages */
for (const [w, h] of SIZES) {
  for (const lang of ['ar', 'en']) {
    const ctx = `${lang} ${w}×${h}`;
    const { page, ctx: bctx, errors } = await open(w, h, lang);
    const r = await page.evaluate((w) => {
      const L = window.__drive.layout;
      const doc = document.documentElement;
      const pul = document.querySelector('.pulley-hit').getBoundingClientRect();
      const beltR = (24 * 8) / (2 * Math.PI) - 0.686 + 2.2; // belt outer radius, mm
      const logo = document.querySelector('.bar-logo').getBoundingClientRect();
      const lt = getComputedStyle(document.querySelector('.bar-logo')).transform;
      // content must stay clear of the drive: scroll each screen to the end, test every text box
      const flangeR = pul.width / 2, pcx = pul.left + flangeR, pcy = pul.top + flangeR;
      const beltTop = document.querySelector('.strip-clip').getBoundingClientRect().top;
      const steps = document.querySelector('.steps')?.getBoundingClientRect() || { left: -1, right: -1, top: -1, bottom: -1 };
      const hits = [];
      for (const s of document.querySelectorAll('.screen')) {
        s.inert = false;
        const was = s.scrollTop;
        s.scrollTop = s.scrollHeight;
        const sx = s.getBoundingClientRect().left;
        for (const el of s.querySelectorAll('h1, h2, p, dt, dd, li, a')) {
          const b = el.getBoundingClientRect();
          if (!b.width) continue;
          const x = b.left - sx; // as if this screen were the one on screen
          const nx = Math.max(x, Math.min(pcx, x + b.width)), ny = Math.max(b.top, Math.min(pcy, b.bottom));
          if (Math.hypot(nx - pcx, ny - pcy) < flangeR) hits.push(`${el.tagName} over pulley`);
          if (b.bottom > beltTop) hits.push(`${el.tagName} over belt`);
          const overSteps = !(x + b.width < steps.left || x > steps.right || b.bottom < steps.top || b.top > steps.bottom);
          if (overSteps) hits.push(`${el.tagName} under buttons`);
        }
        s.scrollTop = was;
      }
      return {
        overflowX: doc.scrollWidth > doc.clientWidth || document.body.scrollWidth > doc.clientWidth,
        pulleyLeft: pul.left + pul.width / 2 < w / 2, axisX: L.cx, beltLeftEdge: L.cx - beltR * L.k,
        logoLeft: logo.left < w / 2, logoMirrored: lt !== 'none' && new DOMMatrix(lt).a < 0, hits: [...new Set(hits)],
        stepsTarget: [...document.querySelectorAll('.step, .bar-tab, .bar-lang')].every((b) => { const r = b.getBoundingClientRect(); return r.width >= 24 && r.height >= 24; }),
      };
    }, w);
    check(!r.overflowX, ctx, 'no sideways scroll');
    check(r.pulleyLeft, ctx, 'pulley on the left');
    check(r.beltLeftEdge < 0, ctx, `pulley cut by the left edge (belt edge at ${r.beltLeftEdge.toFixed(0)} px)`);
    check(r.logoLeft && !r.logoMirrored, ctx, 'logo left, not mirrored');
    check(r.hits.length === 0, ctx, `content clear of pulley, belt and buttons ${r.hits.join(', ')}`);
    check(r.stepsTarget, ctx, 'controls ≥ 24 px');
    // everything on view without vertical scrolling; the 320 px class (2016 phones) may scroll
    const scroll = await page.evaluate(() => [...document.querySelectorAll('.screen')].map((s) => Math.max(0, s.scrollHeight - s.clientHeight)));
    const tiny = Math.min(w, h) <= 320;
    check(tiny || scroll.every((x) => x <= 2), ctx, tiny ? `smallest phone class: scroll allowed (${scroll.join(' / ')} px)` : `both screens fit without vertical scrolling (${scroll.join(' / ')} px)`);
    check(invariantOk(await page.evaluate(measure)), ctx, 'at rest: belt, pulley and content agree');
    const m0 = await page.evaluate(measure);
    check(m0.det > 0, ctx, 'pulley image not mirrored');
    check(errors.length === 0, ctx, `no errors ${errors.join(' | ')}`);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/${w}x${h}-${lang}.png` });
    await bctx.close();
  }
}

/* ------------------------------------------------------------ 2. gestures */
for (const [w, h] of [[390, 844], [1440, 900], [844, 390]]) {
  for (const lang of ['ar', 'en']) {
    const ctx = `${lang} ${w}×${h}`;
    const dir = lang === 'en' ? 1 : -1;
    const nextDx = -dir; // finger direction that brings the next screen (en: leftwards)
    const { page, cdp, ctx: bctx, errors } = await open(w, h, lang);
    const W = w;
    const midY = Math.round(h * 0.35);
    const sx = Math.round(W / 2);

    // content swipe → next, then back
    await touchDrag(cdp, page, sx, midY, nextDx * W * 0.6, 0);
    check(await settled(page, 1), ctx, 'content swipe 60 % → screen 2');
    check(await page.evaluate(() => document.getElementById('s1').inert && !document.getElementById('s2').inert), ctx, 'hidden screen is inert');
    await touchDrag(cdp, page, sx, midY, -nextDx * W * 0.6, 0);
    check(await settled(page, 0), ctx, 'content swipe back → screen 1');

    // partial drag + release (slow, finger stops): returns
    await touchDrag(cdp, page, sx, midY, nextDx * W * 0.2, 0, { steps: 20, stepMs: 20 });
    check(await settled(page, 0), ctx, 'partial 20 % drag, slow release → stays on screen 1');

    // finger follows 1:1 mid-drag, and reverse direction mid-drag
    {
      const pt = (x) => [{ x, y: midY, id: 1 }];
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt(sx) });
      for (let i = 1; i <= 20; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pt(sx + (nextDx * W * 0.5 * i) / 20) }); await page.waitForTimeout(10); }
      await page.waitForTimeout(60); // Chrome delivers pointer moves on the next frame
      const mid = await state(page);
            check(near(mid.p, 0.5, 0.01), ctx, `content follows the finger (p ${mid.p.toFixed(3)})`);
      const mm = await page.evaluate(measure);
      check(invariantOk(mm), ctx, `mid-drag invariant (belt ${mm.beltErrPx.toFixed(3)} px, pulley ${mm.angErrPx.toFixed(3)} px)`);
      for (let i = 1; i <= 20; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pt(sx + nextDx * W * (0.5 - (0.35 * i) / 20)) }); await page.waitForTimeout(10); }
      await page.waitForTimeout(60);
      const back = await state(page);
      check(near(back.p, 0.15, 0.01), ctx, `reverse mid-drag follows back (p ${back.p.toFixed(3)})`);
      await page.waitForTimeout(150);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      check(await settled(page, 0), ctx, 'after reversing, release → screen 1');
    }

    // flick: short and fast
    await touchDrag(cdp, page, sx, midY, nextDx * W * 0.15, 0, { steps: 5, stepMs: 12, holdMs: 0 });
    check(await settled(page, 1), ctx, 'fast flick of 15 % → screen 2');
    await page.evaluate(() => window.__engine.jumpTo(0));

    // cancel (system takes the touch): returns to nearest
    await touchDrag(cdp, page, sx, midY, nextDx * W * 0.4, 0, { cancel: true });
    check(await settled(page, 0), ctx, 'touch cancelled at 40 % → screen 1');

    // vertical swipe is scrolling, not navigation
    await touchDrag(cdp, page, sx, midY + 100, 6, -160, { steps: 10, stepMs: 10, holdMs: 0 });
    await page.waitForTimeout(400);
    check((await state(page)).p === 0, ctx, 'vertical swipe does not move the screens');

    // swipe that starts on a link does not open it
    {
      const link = await page.locator('#s1 .map').boundingBox();
      let popup = false;
      page.context().once('page', () => { popup = true; });
      await touchDrag(cdp, page, link.x + 20, link.y + link.height / 2, nextDx * W * 0.5, 0);
      await settled(page, 1);
      await page.waitForTimeout(300);
      check(!popup, ctx, 'swipe starting on a link does not open it');
      await page.evaluate(() => window.__engine.jumpTo(0));
    }

    // belt drag (mouse): belt follows the pointer, release past half → screen 2
    {
      const belt = await page.locator('.belt-hit').boundingBox();
      const bx = belt.x + belt.width * (dir === 1 ? 0.95 : 0.05), by = belt.y + belt.height / 2;
      await page.mouse.move(bx, by);
      await page.mouse.down();
      for (let i = 1; i <= 20; i++) { await page.mouse.move(bx + (nextDx * W * 0.3 * i) / 20, by); await page.waitForTimeout(10); }
      await page.waitForTimeout(60);
      const before = await page.evaluate(() => window.__drive.stripOffset);
      await page.mouse.move(bx + nextDx * W * 0.3 + nextDx * 10, by);
      await page.waitForTimeout(60);
      const after = await page.evaluate(() => window.__drive.stripOffset);
      const L = await page.evaluate(() => window.__drive.layout.tile);
      let moved = (after - before) % L; if (moved > L / 2) moved -= L; if (moved < -L / 2) moved += L;
      check(near(moved, nextDx * 10, 0.5), ctx, `belt moves with the pointer 1:1 (${moved.toFixed(2)} px for 10 px)`);
      check(near((await state(page)).p, (W * 0.3 + 10) / W, 0.01), ctx, 'belt drag moves the content the same distance');
      for (let i = 1; i <= 10; i++) { await page.mouse.move(bx + nextDx * (W * 0.3 + 10 + W * 0.22 * i / 10), by); await page.waitForTimeout(10); }
      await page.waitForTimeout(150);
      await page.mouse.up();
      check(await settled(page, 1), ctx, 'belt drag past half → screen 2');
      await page.evaluate(() => window.__engine.jumpTo(0));
    }

    // pulley rotation: the turned angle maps to p exactly; > 180° keeps counting; reverse works
    {
      const L = await page.evaluate(() => window.__drive.layout);
      const rk = ((24 * 8) / (2 * Math.PI)) * L.k;
      const full = (W / rk) * (180 / Math.PI); // degrees for a whole screen
      const turn = dir * Math.min(100, full * 0.8); // + = clockwise
      const from = dir === 1 ? -135 : -45;
      await turnPulley(page, from, turn, { release: false });
      await page.waitForTimeout(60);
      const st = await state(page);
      check(near(st.p, (Math.abs(turn) * Math.PI / 180) * rk / W, 0.015), ctx, `pulley turn ${Math.abs(turn).toFixed(0)}° → p ${st.p.toFixed(3)} (expected ${((Math.abs(turn) * Math.PI / 180) * rk / W).toFixed(3)})`);
      const mm = await page.evaluate(measure);
      check(invariantOk(mm), ctx, 'pulley drag: belt and content stay locked to the pulley');
      // keep turning the same way past 180° in total
      const r = await page.locator('.pulley-hit').boundingBox();
      const cx = r.x + r.width / 2, cy = r.y + r.height / 2, R = (r.width / 2) * 0.4;
      const extra = Math.max(120, Math.ceil((0.75 * full - Math.abs(turn)) / 4) * 4);
      for (let a = 1; a <= extra / 4; a++) {
        const deg = from + turn + dir * 4 * a;
        await page.mouse.move(cx + R * Math.cos(deg * Math.PI / 180), cy + R * Math.sin(deg * Math.PI / 180));
        await page.waitForTimeout(10);
      }
      await page.waitForTimeout(60);
      const total = Math.abs(turn) + extra;
      const p2 = (await state(page)).p;
      const expect2 = (total * Math.PI / 180) * rk / W;
      check(expect2 > 1 ? p2 > 1 && p2 < 1.25 : near(p2, expect2, 0.02), ctx, `turned ${total.toFixed(0)}° in one go (> 180°): p ${p2.toFixed(3)}${expect2 > 1 ? ' (rubber band past the end)' : ''}`);
      await page.waitForTimeout(150);
      await page.mouse.up();
      check(await settled(page, 1), ctx, 'release after the long turn → screen 2');
      // reverse direction: turn back the other way past the start
      await turnPulley(page, from + turn + dir * extra, -dir * (total + 60));
      check(await settled(page, 0), ctx, 'turning the pulley back → screen 1');
    }

    // keyboard and buttons
    await page.keyboard.press(dir === 1 ? 'ArrowRight' : 'ArrowLeft');
    check(await settled(page, 1), ctx, 'arrow key toward reading direction → screen 2');
    await page.keyboard.press('Home');
    check(await settled(page, 0), ctx, 'Home → screen 1');
    await page.click('.bar-tab[data-go="1"]');
    check(await settled(page, 1), ctx, 'header tab → screen 2');
    check(await page.evaluate(() => document.querySelector('.bar-tab[data-go="1"]').getAttribute('aria-current') === 'true'), ctx, 'tab shows current screen');
    await page.click('.bar-tab[data-go="0"]');
    check(await settled(page, 0), ctx, 'tab → screen 1');

    // invariant on every frame of a spring animation
    {
      const frames = await page.evaluate((measureSrc) => new Promise((res) => {
        const measure = new Function(`return (${measureSrc})`)();
        const out = [];
        const tick = () => { out.push(measure()); if (window.__engine.moving) requestAnimationFrame(tick); else res(out); };
        window.__engine.goTo(1);
        requestAnimationFrame(tick);
      }), measure.toString());
      const worst = frames.reduce((a, m) => Math.max(a, m.beltErrPx, m.angErrPx, m.blendErrPx, m.contentErrPx), 0);
      check(frames.length > 5 && worst < 0.5, ctx, `every animation frame (${frames.length}) keeps |s − r·θ| < 0.5 px (worst ${worst.toFixed(3)})`);
    }

    // no idle animation
    await settled(page, 1);
    const raf0 = await page.evaluate(() => window.__raf);
    await page.waitForTimeout(1200);
    check((await page.evaluate(() => window.__raf)) === raf0, ctx, 'no requestAnimationFrame at rest');

    // resize keeps the screen and re-locks the drive
    await page.setViewportSize({ width: Math.round(h * 0.9), height: Math.round(w * 0.9) });
    await page.waitForTimeout(250);
    const rs = await state(page);
    const rm = await page.evaluate(measure);
    check(rs.p === 1 && invariantOk(rm), ctx, 'resize/rotate: stays on screen 2, drive re-locked');

    check(errors.length === 0, ctx, `no errors ${errors.join(' | ')}`);
    await bctx.close();
  }
}

/* ------------------------------------------------------------ 3. reduced motion, deep link */
for (const lang of ['ar', 'en']) {
  const ctx = `${lang} reduced-motion`;
  const { page, ctx: bctx } = await open(390, 844, lang, { reduced: true });
  await page.click('.bar-tab[data-go="1"]');
  await page.waitForTimeout(30);
  const s = await state(page);
  check(s.p === 1 && !s.moving, ctx, 'button jumps without animation');
  check(invariantOk(await page.evaluate(measure)), ctx, 'drive still matches the screen');
  await bctx.close();
  const d = await open(390, 844, lang, { hash: '#history' });
  check((await state(d.page)).p === 1, `${lang} deep link`, '#history opens screen 2');
  await d.ctx.close();
}

await browser.close();
await server.httpServer.close();

const failed = results.filter((r) => !r.ok);
for (const r of results) console.log(`${r.ok ? '✓' : '✗'} [${r.ctx}] ${r.msg}`);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
