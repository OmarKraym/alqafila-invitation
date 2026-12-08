/**
 * Draws the outer-ring engraving as a polar texture (x = angle, y = radius)
 * in real Chrome, so Arabic is shaped and joined correctly.
 * Output: tools/bearing/out/engraving-outer.png (white = engraved)
 *   node tools/bearing/engraving.mjs
 */
import { chromium } from 'playwright-core';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import content from '../../src/content.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const proj = path.resolve(here, '../..');
const P = JSON.parse(readFileSync(path.join(here, 'params.json'), 'utf8'));
const font = (p) => readFileSync(path.join(proj, 'node_modules', p)).toString('base64');
const fonts = {
  arAr: font('@fontsource-variable/alexandria/files/alexandria-arabic-wght-normal.woff2'),
  arLat: font('@fontsource-variable/alexandria/files/alexandria-latin-wght-normal.woff2'),
  en: font('@fontsource-variable/archivo/files/archivo-latin-wdth-normal.woff2'),
};

const faceInner = P.outerShoulderR + P.chamfer;
const faceOuter = P.outerR - P.chamfer;
const rMid = (faceInner + faceOuter) / 2;
const job = {
  W: P.engraving.width,
  H: P.engraving.height,
  pxU: P.engraving.width / (2 * Math.PI * rMid), // canvas px per unit along the arc
  pxV: P.engraving.height / (faceOuter - faceInner), // canvas px per unit across the face
  capUnits: 0.072,
  names: content.company.engraving.names,
  founded: content.company.engraving.founded,
};

const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const page = await browser.newPage();
await page.setContent(`<style>
@font-face{font-family:A;src:url(data:font/woff2;base64,${fonts.arAr}) format('woff2');font-weight:100 900;unicode-range:U+0600-06FF,U+FB50-FDFF,U+FE70-FEFC}
@font-face{font-family:A;src:url(data:font/woff2;base64,${fonts.arLat}) format('woff2');font-weight:100 900;unicode-range:U+0000-00FF}
@font-face{font-family:E;src:url(data:font/woff2;base64,${fonts.en}) format('woff2');font-weight:100 900;font-stretch:62% 125%}
</style><canvas id=c></canvas>`);
const dataUrl = await page.evaluate(async (job) => {
  await document.fonts.load('600 100px A', 'شركة');
  await document.fonts.load('600 100px A', '1994');
  await document.fonts.load('600 100px E', 'AL');
  const { W, H, pxU, pxV } = job;
  const c = document.getElementById('c');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#fff';
  const sx = pxU / pxV; // draw in "V pixels", squeeze along the arc

  // Font sizes so the Latin cap height is capUnits; Arabic matched by eye.
  const capPx = job.capUnits * pxV;
  const enSize = capPx / 0.71;
  const arSize = enSize * 1.02;
  const enFont = `600 ${enSize}px E`;
  const arFont = `560 ${arSize}px A`;

  // A run = list of parts, laid out left to right in visual order.
  function measure(part) {
    ctx.font = part.font;
    ctx.direction = part.dir;
    if (part.track) {
      let w = 0;
      for (const ch of part.text) w += ctx.measureText(ch).width + part.track;
      return w - part.track;
    }
    return ctx.measureText(part.text).width;
  }
  function drawPart(part, x, y) {
    ctx.font = part.font;
    ctx.direction = part.dir;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    if (part.diamond) {
      const s = part.size;
      ctx.beginPath();
      ctx.moveTo(x + s / 2, y - capPx / 2 - s / 2);
      ctx.lineTo(x + s, y - capPx / 2);
      ctx.lineTo(x + s / 2, y - capPx / 2 + s / 2);
      ctx.lineTo(x, y - capPx / 2);
      ctx.closePath();
      ctx.fill();
      return;
    }
    if (part.track) {
      for (const ch of part.text) {
        ctx.fillText(ch, x, y);
        x += ctx.measureText(ch).width + part.track;
      }
      return;
    }
    if (part.dir === 'rtl') {
      ctx.textAlign = 'right';
      ctx.fillText(part.text, x + measure(part), y);
    } else ctx.fillText(part.text, x, y);
  }
  const gap = enSize * 0.75;
  const diamond = { diamond: true, size: capPx * 0.42 };
  const en = (t) => ({ text: t, font: enFont, dir: 'ltr', track: enSize * 0.13 });
  const ar = (t) => ({ text: t, font: arFont, dir: 'rtl' });
  const runs = [
    // top arc, letters upright: visual order  English ◆ Arabic (Arabic on the right)
    { centerU: 0.75, flip: false, parts: [en(job.names.en), diamond, ar(job.names.ar)] },
    // bottom arc, letter tops toward the centre
    { centerU: 0.25, flip: true, parts: [en(job.founded.en), diamond, ar(job.founded.ar)] },
  ];
  const report = [];
  for (const run of runs) {
    const widths = run.parts.map((p) => (p.diamond ? p.size : measure(p)));
    const total = widths.reduce((a, b) => a + b, 0) + gap * (run.parts.length - 1);
    report.push({ degrees: ((total * sx) / W) * 360 });
    for (const shift of [-W, 0, W]) {
      ctx.save();
      ctx.translate(run.centerU * W + shift, H / 2);
      if (run.flip) ctx.rotate(Math.PI);
      ctx.scale(sx, 1);
      let x = -total / 2;
      const baseline = capPx / 2;
      run.parts.forEach((p, i) => {
        drawPart(p, x, baseline);
        x += widths[i] + gap;
      });
      ctx.restore();
    }
  }
  window.__report = report;
  return c.toDataURL('image/png');
}, job);
console.log('arc spans (deg):', await page.evaluate(() => window.__report.map((r) => r.degrees.toFixed(1))));
await browser.close();
mkdirSync(path.join(here, 'out'), { recursive: true });
writeFileSync(path.join(here, 'out/engraving-outer.png'), Buffer.from(dataUrl.split(',')[1], 'base64'));
console.log('wrote out/engraving-outer.png');
