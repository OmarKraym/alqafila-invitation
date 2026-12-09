/**
 * Control-panel test with a fake GitHub API (no real token, nothing is pushed).
 *   npm run build && node tests/admin.test.mjs
 *
 * The fake implements what the panel uses: contents (read), git refs, commits,
 * blobs and trees (one commit per save), and the Actions runs list.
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
// Fixed starting point: the live content.json changes whenever the panel is used.
// Exhibition name reset to an unconfirmed example; hours as they are live (reversed).
const live = JSON.parse(readFileSync('src/content.json', 'utf8'));
live.event.name = { value: { ar: '[اسم المعرض]', en: '[Exhibition name]' }, confirmed: false };
live.event.hours = { ...live.event.hours, value: '18:00 - 10:00', confirmed: true };
const content = `${JSON.stringify(live, null, 2)}\n`;
const b64 = (t) => Buffer.from(t, 'utf8').toString('base64');
const unb64 = (s) => Buffer.from(s, 'base64').toString('utf8');
const PNG = readFileSync('tests/fixtures/brand-test.png');

function fakeRepo(files) {
  const repo = { files: new Map(Object.entries(files).map(([p, text], i) => [p, { b64: b64(text), sha: `blob${i}` }])), head: 'c0', n: 0, blobs: new Map(), trees: new Map(), commits: [] };
  repo.text = (p) => (repo.files.has(p) ? unb64(repo.files.get(p).b64) : null);
  return repo;
}

function mockGitHub(page, repo) {
  return page.route('https://api.github.com/**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname.replace('/repos/OmarKraym/alqafila-invitation', '');
    const auth = req.headers()['authorization'];
    const readOnly = auth === 'Bearer read-token';
    if (auth !== 'Bearer good-token' && !readOnly) return route.fulfill({ status: 401, json: { message: 'Bad credentials' } });
    const m = req.method();
    if (readOnly && m !== 'GET') return route.fulfill({ status: 403, json: { message: 'Resource not accessible by personal access token' } });
    if (path.startsWith('/contents/') && m === 'GET') {
      const f = repo.files.get(decodeURIComponent(path.slice('/contents/'.length)));
      return f ? route.fulfill({ json: { sha: f.sha, content: f.b64.replace(/(.{60})/g, '$1\n') } }) : route.fulfill({ status: 404, json: { message: 'Not Found' } });
    }
    if (path === '/git/ref/heads/main') return route.fulfill({ json: { object: { sha: repo.head } } });
    if (path.startsWith('/git/commits/') && m === 'GET') return route.fulfill({ json: { sha: path.split('/').pop(), tree: { sha: `tree-${path.split('/').pop()}` } } });
    if (path === '/git/blobs' && m === 'POST') {
      const sha = `blob-new-${++repo.n}`;
      repo.blobs.set(sha, req.postDataJSON().content);
      return route.fulfill({ status: 201, json: { sha } });
    }
    if (path === '/git/trees' && m === 'POST') {
      const sha = `tree-new-${++repo.n}`;
      repo.trees.set(sha, req.postDataJSON().tree);
      return route.fulfill({ status: 201, json: { sha } });
    }
    if (path === '/git/commits' && m === 'POST') {
      const body = req.postDataJSON();
      const sha = `c${++repo.n}`;
      repo.commits.push({ sha, message: body.message, parents: body.parents, tree: repo.trees.get(body.tree) });
      return route.fulfill({ status: 201, json: { sha } });
    }
    if (path === '/git/refs/heads/main' && m === 'PATCH') {
      const c = repo.commits.find((x) => x.sha === req.postDataJSON().sha);
      if (c.parents[0] !== repo.head) return route.fulfill({ status: 422, json: { message: 'Update is not a fast forward' } });
      for (const e of c.tree) {
        if (e.sha === null) repo.files.delete(e.path);
        else repo.files.set(e.path, { b64: repo.blobs.get(e.sha), sha: e.sha });
      }
      repo.head = c.sha;
      c.applied = true;
      return route.fulfill({ json: { object: { sha: c.sha } } });
    }
    if (path === '/actions/runs') return route.fulfill({ json: { workflow_runs: [{ head_sha: repo.head, status: 'completed', conclusion: 'success' }] } });
    return route.fulfill({ status: 404, json: { message: 'Not Found' } });
  });
}

const frameText = async (page, text) => {
  try {
    await page.frameLocator('#frame').locator(`text=${text}`).first().waitFor({ timeout: 8000 });
    return true;
  } catch {
    return false;
  }
};
const status = (page) => page.textContent('#status');

async function signIn(page, tokenValue = 'good-token') {
  await page.goto(`${base}admin/`);
  await page.fill('#token', tokenValue);
  await page.click('button[type=submit]');
  await page.waitForSelector('#f-name-ar');
}

for (const [w, h, label] of [[390, 844, 'phone'], [1366, 900, 'desktop']]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, isMobile: w < 500, hasTouch: w < 500 });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const repo = fakeRepo({ 'src/content.json': content });
  await mockGitHub(page, repo);
  await page.goto(`${base}admin/`);

  // Wrong token → clear message, back to sign-in
  await page.fill('#token', 'bad-token');
  await page.click('button[type=submit]');
  await page.waitForSelector('.alert--error');
  check((await page.textContent('.alert--error')).includes('غير صحيح'), `${label}: wrong token shows an Arabic error`);

  // Good token → editor with the published content
  await page.fill('#token', 'good-token');
  await page.click('button[type=submit]');
  await page.waitForSelector('#f-name-ar');
  check((await page.inputValue('#f-name-ar')) === '[اسم المعرض]', `${label}: editor loads content.json`);
  check(await page.isDisabled('#save') && await page.isDisabled('#draft'), `${label}: publish and draft disabled with no changes`);
  check((await page.inputValue('#f-hours-from')) === '18:00' && (await page.inputValue('#f-hours-to')) === '10:00', `${label}: hours shown as from / to`);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/admin-${label}-1.png`, fullPage: false });

  // Confirmed placeholder and reversed hours → publish is blocked, both fields marked
  await page.check('#f-name-ok');
  await page.click('#save');
  await page.waitForSelector('.savebar__status.is-error');
  check(repo.commits.length === 0, `${label}: nothing committed while there are errors`);
  check(await page.$('[data-field="name"].has-error'), `${label}: confirmed example name is marked`);
  check(await page.$('[data-field="hours"].has-error') && (await status(page)).includes('مقلوبة'), `${label}: reversed hours are caught («مقلوبة»)`);

  // Real values → the preview (the real page) shows them
  await page.fill('#f-name-ar', 'معرض ليبيا للصناعة');
  await page.fill('#f-name-en', 'Libya Industry Expo');
  await page.fill('#f-hours-from', '10:00');
  await page.fill('#f-hours-to', '18:00');
  await page.fill('#f-booth', 'C-7');
  await page.check('#f-booth-ok');
  check(await frameText(page, 'معرض ليبيا للصناعة'), `${label}: preview shows the new name`);
  check(await frameText(page, 'C-7'), `${label}: preview shows the booth`);
  check(await page.frameLocator('#frame').locator('.pulley-frame').first().isVisible(), `${label}: preview has the pulley (the real page, not a copy)`);

  // Save as draft → one commit with the draft only; the public file is unchanged
  await page.click('#draft');
  await page.waitForFunction(() => document.querySelector('#status')?.textContent.includes('تم حفظ المسودة'));
  const draft = JSON.parse(repo.text('src/content.draft.json') || '{}');
  check(repo.commits.length === 1 && repo.commits[0].tree.map((e) => e.path).join() === 'src/content.draft.json', `${label}: draft = one commit, draft file only`);
  check(draft.event?.name?.value?.ar === 'معرض ليبيا للصناعة' && repo.text('src/content.json') === content, `${label}: draft saved, public content unchanged`);
  check(!(await page.isDisabled('#save')), `${label}: publish still available after the draft`);

  // Publish → one commit: content.json written and the draft removed
  await page.click('#save');
  await page.waitForFunction(() => document.querySelector('#status')?.textContent.includes('تم'));
  const pub = JSON.parse(repo.text('src/content.json'));
  const c2 = repo.commits[1];
  check(c2 && c2.tree.some((e) => e.path === 'src/content.json') && c2.tree.some((e) => e.path === 'src/content.draft.json' && e.sha === null), `${label}: publish = one commit (content + draft removal)`);
  check(!repo.files.has('src/content.draft.json'), `${label}: no draft left after publishing`);
  check(pub.event.name.value.ar === 'معرض ليبيا للصناعة' && pub.event.name.confirmed && pub.event.booth.value === 'C-7' && pub.event.hours.value === '10:00 – 18:00', `${label}: published JSON has the new values (Arabic intact, hours 10:00 – 18:00)`);
  check(pub.about && pub.about.fields.length === 4 && pub.company.founded === 1994, `${label}: new sections saved into the content (fields, founding year)`);
  await page.waitForFunction(() => document.querySelector('#status')?.textContent.includes('تم النشر'), null, { timeout: 15000 });
  check(true, `${label}: deploy status reaches «تم النشر»`);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/admin-${label}-2.png`, fullPage: false });

  // Someone else published meanwhile → conflict message, nothing overwritten
  repo.files.get('src/content.json').sha = 'changed-elsewhere';
  const commitsBefore = repo.commits.length;
  await page.fill('#f-hall', '5');
  await page.click('#save');
  await page.waitForSelector('.savebar__status.is-error');
  check((await status(page)).includes('أعد تحميل') && repo.commits.length === commitsBefore, `${label}: conflict tells you to reload, no commit`);

  // Lists: add a milestone and a field of activity
  const ms = await page.locator('.milestone-edit').count();
  await page.click('text=+ إضافة محطة');
  check((await page.locator('.milestone-edit').count()) === ms + 1, `${label}: add milestone`);
  const fields = await page.locator('[data-field^="activity-"]').count();
  await page.click('text=+ إضافة مجال');
  check((await page.locator('[data-field^="activity-"]').count()) === fields + 1, `${label}: add field of activity`);

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
  check(!overflow, `${label}: no horizontal overflow`);
  check(errors.length === 0, `${label}: no script errors ${errors.join(' | ')}`);
  await ctx.close();
}

// Brands, images, preview of screen 2, English, WhatsApp
{
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 } });
  const page = await ctx.newPage();
  const fixed = structuredClone(live);
  fixed.event.hours.value = '10:00 – 18:00';
  const repo = fakeRepo({ 'src/content.json': `${JSON.stringify(fixed, null, 2)}\n` });
  await mockGitHub(page, repo);
  await signIn(page);

  await page.click('text=+ إضافة علامة');
  await page.setInputFiles('#f-brand-0-logo', { name: 'brand.png', mimeType: 'image/png', buffer: PNG });
  await page.waitForSelector('[data-field="brand-0"] .thumb:not([hidden])');
  check(true, 'brand logo: PNG accepted, thumbnail shown');
  await page.setInputFiles('#f-brand-0-logo', { name: 'x.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>') });
  check((await page.textContent('[data-field="brand-0"] .input-error')).includes('غير مدعوم'), 'brand logo: SVG refused');
  await page.check('#f-brand-0-ok');
  await page.click('#save');
  await page.waitForSelector('[data-field="brand-0"].has-error');
  check(repo.commits.length === 0, 'confirmed brand without a name is blocked');
  await page.fill('#f-brand-0-name', 'TEST BRAND');

  // preview: screen 2, with the uploaded logo (not on GitHub yet)
  await page.click('[data-seg="screen:2"]');
  check(await frameText(page, 'TEST BRAND') || (await page.frameLocator('#frame').locator('.brand img').count()) === 1, 'preview shows the new brand on screen 2');
  const progress = await page.frameLocator('#frame').locator('html').evaluate(() => new Promise((r) => setTimeout(() => r(window.__engine?.progress), 300)));
  check(progress === 1, 'preview opens on screen 2');
  const brandSrc = await page.frameLocator('#frame').locator('.brand img').getAttribute('src');
  check(/^data:image\/webp/.test(brandSrc), 'preview uses the converted WebP before it is uploaded');

  await page.fill('#f-whatsapp', '0912');
  await page.click('#save');
  await page.waitForSelector('[data-field="whatsapp"].has-error');
  check(repo.commits.length === 0, 'short WhatsApp number is blocked');
  await page.fill('#f-whatsapp', '218 91 234 5678');
  await page.click('#save');
  await page.waitForFunction(() => document.querySelector('#status')?.textContent.includes('تم'));
  const pub = JSON.parse(repo.text('src/content.json'));
  const logo = pub.about.brands[0]?.logo || '';
  check(/^assets\/uploads\/brand-[a-z0-9]+\.webp$/.test(logo) && repo.files.has(`public/${logo}`), `brand logo uploaded in the same commit → public/${logo}`);
  check(repo.commits.length === 1, 'publish with an image is still one commit');
  const webp = Buffer.from(repo.files.get(`public/${logo}`).b64, 'base64');
  check(webp.subarray(0, 4).toString() === 'RIFF' && webp.subarray(8, 12).toString() === 'WEBP', 'uploaded file is a real WebP');

  await page.click('[data-seg="screen:1"]');
  await page.waitForTimeout(300);
  await page.frameLocator('#frame').locator('#s1').waitFor();
  const href = await page.frameLocator('#frame').locator('#s1 a[href*="wa.me"]').getAttribute('href');
  check(/^https:\/\/wa\.me\/218912345678\?text=/.test(href), `preview WhatsApp button → ${href.slice(0, 40)}…`);
  await page.click('[data-seg="lang:en"]');
  await page.waitForFunction(() => document.getElementById('frame').contentDocument?.documentElement.dir === 'ltr', null, { timeout: 8000 }).catch(() => {});
  const dir = await page.frameLocator('#frame').locator('html').getAttribute('dir');
  check(dir === 'ltr', 'preview switches to English (ltr)');
  const csp = await page.evaluate(() => document.querySelector('meta[http-equiv="Content-Security-Policy"]')?.content || '');
  check(/connect-src https:\/\/api\.github\.com/.test(csp) && /script-src 'self'/.test(csp), 'panel has a Content-Security-Policy');
  await ctx.close();
}

// A draft waiting on GitHub → the panel opens it, says it is not published
{
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 } });
  const page = await ctx.newPage();
  const d = structuredClone(live);
  d.event.booth = { value: 'D-9', confirmed: true };
  const repo = fakeRepo({ 'src/content.json': content, 'src/content.draft.json': `${JSON.stringify(d, null, 2)}\n` });
  await mockGitHub(page, repo);
  await signIn(page);
  check((await page.inputValue('#f-booth')) === 'D-9', 'an existing draft is opened');
  check((await status(page)).includes('لم تُنشر'), 'status says the draft is not published');
  await ctx.close();
}

// A key with Contents: Read-only signs in but cannot save → message says what to change
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  const repo = fakeRepo({ 'src/content.json': content });
  await mockGitHub(page, repo);
  await signIn(page, 'read-token');
  await page.fill('#f-hall', '4');
  await page.click('#draft');
  await page.waitForSelector('.savebar__status.is-error');
  const msg = await status(page);
  check(msg.includes('Read and write') && msg.includes('Read-only') && msg.includes('لا حاجة لمفتاح جديد'), 'read-only key: save error explains the exact fix');
  await ctx.close();
}

await browser.close();
await new Promise((r) => server.httpServer.close(r));
for (const r of results) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.msg}`);
const bad = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - bad} passed, ${bad} failed`);
process.exit(bad ? 1 : 0);
