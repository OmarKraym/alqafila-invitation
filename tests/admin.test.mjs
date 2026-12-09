/**
 * Control-panel test with a fake GitHub API (no real token, nothing is pushed).
 *   npm run build && node tests/admin.test.mjs
 */
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import { readFileSync, mkdirSync } from 'node:fs';

const SHOTS = process.env.SHOTS;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const server = await preview({ preview: { port: 4191, strictPort: false }, build: { outDir: 'dist' } });
const base = server.resolvedUrls.local[0];
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });

const results = [];
const check = (ok, msg) => results.push({ ok: !!ok, msg });
// Fixed starting point: the live content.json changes whenever the panel is used,
// so the test starts from it with the exhibition name reset to an unconfirmed example.
const live = JSON.parse(readFileSync('src/content.json', 'utf8'));
live.event.name = { value: { ar: '[اسم المعرض]', en: '[Exhibition name]' }, confirmed: false };
const content = `${JSON.stringify(live, null, 2)}\n`;
const b64 = (t) => Buffer.from(t, 'utf8').toString('base64');

function mockGitHub(page, state) {
  return page.route('https://api.github.com/**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const auth = req.headers()['authorization'];
    const readOnly = auth === 'Bearer read-token';
    if (auth !== 'Bearer good-token' && !readOnly) return route.fulfill({ status: 401, json: { message: 'Bad credentials' } });
    if (readOnly && req.method() === 'PUT') return route.fulfill({ status: 403, json: { message: 'Resource not accessible by personal access token' } });
    if (url.pathname.endsWith('/contents/src/content.json') && req.method() === 'GET')
      return route.fulfill({ json: { sha: state.sha, content: b64(state.text).replace(/(.{60})/g, '$1\n') } });
    if (url.pathname.endsWith('/contents/src/content.json') && req.method() === 'PUT') {
      const body = req.postDataJSON();
      state.puts.push(body);
      if (body.sha !== state.sha) return route.fulfill({ status: 409, json: { message: 'sha mismatch' } });
      state.text = Buffer.from(body.content, 'base64').toString('utf8');
      state.sha = `sha${state.puts.length}`;
      return route.fulfill({ json: { content: { sha: state.sha }, commit: { sha: `commit${state.puts.length}` } } });
    }
    if (url.pathname.endsWith('/actions/runs'))
      return route.fulfill({ json: { workflow_runs: [{ head_sha: `commit${state.puts.length}`, status: 'completed', conclusion: 'success' }] } });
    return route.fulfill({ status: 404, json: {} });
  });
}

for (const [w, h, label] of [[390, 844, 'phone'], [1366, 900, 'desktop']]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, isMobile: w < 500, hasTouch: w < 500 });
  const page = await ctx.newPage();
  const state = { sha: 'sha0', text: content, puts: [] };
  await mockGitHub(page, state);
  await page.goto(`${base}admin/`);

  // Wrong token → clear message, back to sign-in
  await page.fill('#token', 'bad-token');
  await page.click('button[type=submit]');
  await page.waitForSelector('.alert--error');
  check((await page.textContent('.alert--error')).includes('غير صحيح'), `${label}: wrong token shows an Arabic error`);

  // Good token → editor with data from "GitHub"
  await page.fill('#token', 'good-token');
  await page.click('button[type=submit]');
  await page.waitForSelector('#f-name-ar');
  check((await page.inputValue('#f-name-ar')) === '[اسم المعرض]', `${label}: editor loads content.json`);
  check(await page.isDisabled('#save'), `${label}: save disabled with no changes`);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/admin-${label}-1.png`, fullPage: false });

  // Confirm a placeholder → blocked by validation
  await page.check('#f-name-ok');
  await page.click('#save');
  await page.waitForSelector('.savebar__status.is-error');
  check(state.puts.length === 0, `${label}: confirmed placeholder is not saved`);
  check(await page.$('[data-field="name"].has-error'), `${label}: the field with the problem is marked`);

  // Real values → saved, preview shows them, payload is correct UTF-8 JSON
  await page.fill('#f-name-ar', 'معرض ليبيا للصناعة');
  await page.fill('#f-name-en', 'Libya Industry Expo');
  await page.fill('#f-booth', 'C-7');
  await page.check('#f-booth-ok');
  await page.waitForTimeout(400);
  const previewText = await page.frameLocator('#frame').locator('body').innerText();
  check(previewText.includes('معرض ليبيا للصناعة') && previewText.includes('C-7'), `${label}: live preview shows the new values`);
  await page.click('#save');
  await page.waitForFunction(() => document.querySelector('#status')?.textContent.includes('تم'));
  const saved = JSON.parse(state.text);
  check(saved.event.name.value.ar === 'معرض ليبيا للصناعة' && saved.event.name.confirmed && saved.event.booth.value === 'C-7', `${label}: saved JSON has the new values (Arabic intact)`);
  check(state.puts[0]?.sha === 'sha0' && state.puts[0]?.branch === 'main', `${label}: commit sent with the loaded sha to main`);
  await page.waitForFunction(() => document.querySelector('#status')?.textContent.includes('تم النشر'), null, { timeout: 15000 });
  check(true, `${label}: deploy status reaches «تم النشر»`);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/admin-${label}-2.png`, fullPage: false });

  // Someone else changed the file → conflict message, nothing overwritten
  state.sha = 'changed-elsewhere';
  await page.fill('#f-hall', '5');
  await page.click('#save');
  await page.waitForSelector('.savebar__status.is-error');
  check((await page.textContent('#status')).includes('أعد تحميل'), `${label}: conflict tells you to reload`);

  // Add a milestone row
  const before = await page.locator('.milestone-edit').count();
  await page.click('text=+ إضافة محطة');
  check((await page.locator('.milestone-edit').count()) === before + 1, `${label}: add milestone`);

  // No sideways scroll on the panel
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
  check(!overflow, `${label}: no horizontal overflow`);
  await ctx.close();
}

// New content blocks: examples can't be confirmed, WhatsApp must be a real number
{
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 } });
  const page = await ctx.newPage();
  const state = { sha: 'sha0', text: content, puts: [] };
  await mockGitHub(page, state);
  await page.goto(`${base}admin/`);
  await page.fill('#token', 'good-token');
  await page.click('button[type=submit]');
  await page.waitForSelector('#f-valueProp-ar');
  await page.check('#f-solution-0-ok');
  await page.click('#save');
  await page.waitForSelector('.savebar__status.is-error');
  check(state.puts.length === 0 && (await page.$('[data-field="solution-0"].has-error')), 'solution still marked [مثال] cannot be confirmed');
  await page.fill('#f-solution-0-text-ar', 'مدحرجات أسطوانية وكروية للمعدات الثقيلة.');
  await page.fill('#f-solution-0-text-en', 'Cylindrical and spherical bearings for heavy equipment.');
  await page.fill('#f-whatsapp', '0912');
  await page.check('#f-whatsapp-ok');
  await page.click('#save');
  await page.waitForSelector('[data-field="whatsapp"].has-error');
  check(state.puts.length === 0, 'short WhatsApp number is blocked');
  await page.fill('#f-whatsapp', '218 91 234 5678');
  await page.click('#save');
  await page.waitForFunction(() => document.querySelector('#status')?.textContent.includes('تم'));
  const saved = JSON.parse(state.text);
  check(saved.contact.whatsapp.confirmed && saved.solutions.items[0].confirmed && saved.solutions.items[0].text.ar.startsWith('مدحرجات'), 'solution and WhatsApp saved');
  await page.waitForTimeout(400);
  const href = await page.frameLocator('#frame').locator('#s1 a[href*="wa.me"]').getAttribute('href');
  check(/^https:\/\/wa\.me\/218912345678\?text=/.test(href), `preview WhatsApp button → ${href.slice(0, 40)}…`);
  await page.click('.seg__btn:has-text("English")');
  await page.waitForTimeout(400);
  const dir = await page.frameLocator('#frame').locator('html').getAttribute('dir');
  check(dir === 'ltr', 'preview switches to English (ltr)');
  await ctx.close();
}

// A key with Contents: Read-only signs in but cannot save → message says what to change
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  const state = { sha: 'sha0', text: content, puts: [] };
  await mockGitHub(page, state);
  await page.goto(`${base}admin/`);
  await page.fill('#token', 'read-token');
  await page.click('button[type=submit]');
  await page.waitForSelector('#f-hall');
  await page.fill('#f-hall', '4');
  await page.click('#save');
  await page.waitForSelector('.savebar__status.is-error');
  const msg = await page.textContent('#status');
  check(msg.includes('Read and write') && msg.includes('Read-only') && msg.includes('لا حاجة لمفتاح جديد'), 'read-only key: save error explains the exact fix');
  await ctx.close();
}

await browser.close();
await new Promise((r) => server.httpServer.close(r));
for (const r of results) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.msg}`);
const bad = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - bad} passed, ${bad} failed`);
process.exit(bad ? 1 : 0);
