/**
 * Countdown states with a fake clock.  npm run build && node tests/countdown.test.mjs
 */
import { chromium } from 'playwright-core';
import { preview } from 'vite';

const server = await preview({ preview: { port: 4193, strictPort: false }, build: { outDir: process.env.OUT_DIR || 'dist' } });
const base = server.resolvedUrls.local[0];
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const results = [];
const check = (ok, msg) => results.push({ ok: !!ok, msg });

async function at(time) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  await page.clock.install({ time: new Date(time) });
  await page.goto(base);
  await page.clock.runFor(1500);
  const r = await page.evaluate(() => {
    const box = document.querySelector('[data-countdown]');
    if (!box) return { exists: false };
    const nums = [...box.querySelectorAll('[data-unit]')].map((n) => n.textContent);
    return {
      exists: true,
      visible: !box.hidden && box.getBoundingClientRect().height > 0,
      tiles: !box.querySelector('[data-tiles]').hidden,
      open: !box.querySelector('[data-open]').hidden,
      nums,
      start: box.dataset.start,
      label: box.getAttribute('aria-label'),
    };
  });
  return { r, page, ctx };
}

// Read the start from the page itself
const probe = await at('2020-01-01T00:00:00Z');
const start = Date.parse(probe.r.start);
await probe.ctx.close();
check(probe.r.exists, `countdown is rendered (start ${probe.r.start})`);

// 2 days, 3 hours, 4 minutes, 5 seconds before the start
{
  const t = start - ((2 * 24 + 3) * 3600 + 4 * 60 + 5) * 1000;
  const { r, page, ctx } = await at(t + 1500 - 1500); // runFor adds 1.5 s
  const expect = ['02', '03', '04', '04'];
  check(r.visible && r.tiles && !r.open, 'before start: tiles shown');
  check(JSON.stringify(r.nums.slice(0, 3)) === JSON.stringify(expect.slice(0, 3)) && ['03', '04'].includes(r.nums[3]), `before start: shows ${r.nums.join(':')} (expected 02:03:04:03-04)`);
  check(r.label && r.label.includes('يبدأ المعرض خلال'), `before start: aria-label "${r.label}"`);
  await page.clock.runFor(3000);
  const s2 = await page.evaluate(() => document.querySelector('[data-unit=s]').textContent);
  check(s2 !== r.nums[3], `ticks every second (${r.nums[3]} → ${s2})`);
  await ctx.close();
}
// During the exhibition
{
  const { r, ctx } = await at(start + 3600 * 1000);
  check(r.visible && r.open && !r.tiles, 'during exhibition: «المعرض مفتوح الآن | Open now» shown');
  await ctx.close();
}
// After the end (10 days later)
{
  const { r, ctx } = await at(start + 10 * 86400 * 1000);
  check(!r.visible, 'after the end: countdown hidden');
  await ctx.close();
}

await browser.close();
await new Promise((r) => server.httpServer.close(r));
for (const r of results) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.msg}`);
const bad = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - bad} passed, ${bad} failed`);
process.exit(bad ? 1 : 0);
