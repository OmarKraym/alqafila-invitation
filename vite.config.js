import { defineConfig } from 'vite';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { renderPage, renderTitle, renderIcs } from './src/render/page.js';
import content from './src/content.js';

const SITE_URL = 'https://omarkraym.github.io/alqafila-invitation/';

/**
 * The page text is rendered into index.html (Arabic) and en/index.html
 * (English) at build time, so it shows before any JavaScript runs.
 *   npm run dev   → preview mode: unconfirmed fields shown and marked
 *   npm run build → public mode: unconfirmed fields left out
 * INVITE_FIXTURE=longest|timeline swaps in a test fixture (tests only).
 */
async function loadContent() {
  const fixture = process.env.INVITE_FIXTURE;
  if (!fixture) return content;
  const file = path.resolve(process.cwd(), 'tests/fixtures', `${fixture.replace(/[^a-z-]/g, '')}.js`);
  const mod = await import(`${pathToFileURL(file).href}?t=${Date.now()}`);
  return mod.default;
}

const isEnglishPage = (file) => /[\\/]en[\\/]index\.html$/.test(file);
const isAdminPage = (file) => /[\\/]admin[\\/]/.test(file);

function invitationHtml() {
  return {
    name: 'alqafila-render-invitation',
    async transformIndexHtml(html, ctx) {
      if (isAdminPage(ctx.filename)) return html;
      const data = await loadContent();
      const mode = process.env.INVITE_MODE || (ctx.server ? 'preview' : 'public');
      const lang = isEnglishPage(ctx.filename) ? 'en' : 'ar';
      const assetBase = lang === 'en' ? '../' : '';
      return html
        .replace(/<!--app-->[\s\S]*?<!--\/template-note-->/, renderPage(data, { mode, lang, assetBase }))
        .replace(/<title data-title>[^<]*<\/title>/, `<title>${renderTitle(data, lang)}</title>`);
    },
    // «أضف إلى التقويم»: an .ics file built from the confirmed dates
    async generateBundle() {
      const ics = renderIcs(await loadContent(), SITE_URL);
      if (ics) this.emitFile({ type: 'asset', fileName: 'invite.ics', source: ics });
    },
    configureServer(server) {
      server.middlewares.use('/invite.ics', async (_req, res) => {
        res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
        res.end(renderIcs(await loadContent(), SITE_URL) || '');
      });
    },
  };
}

/**
 * Makes dist/index.html work when opened by double-click (file://):
 * browsers block module scripts and crossorigin requests there, so the small
 * script is inlined as a classic script at the end of <body>.
 */
function openableFromDisk() {
  return {
    name: 'alqafila-openable-from-disk',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(html, ctx) {
        // Only the invitation pages; the admin page is used online and stays a module.
        if (!/(^|[\\/])index\.html$/.test(ctx.filename) || isAdminPage(ctx.filename)) return html;
        let out = html.replace(/\s+crossorigin(="[^"]*")?/g, '');
        const chunk = ctx.chunk;
        if (!chunk) return out;
        // Both pages load the same script, so each entry is an empty facade that imports one shared chunk.
        let target = chunk;
        const ownCode = chunk.code.replace(/import\s*["'][^"']+["'];?/g, '').trim();
        if (chunk.imports.length === 1 && !ownCode) target = ctx.bundle[chunk.imports[0]];
        if (!target || target.imports.length || target.dynamicImports.length || /(^|[;\n}])\s*export\s*[{*]/.test(target.code)) return out;
        for (const f of [chunk.fileName, target.fileName]) {
          const name = f.split('/').pop().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          out = out.replace(new RegExp(`<script type="module"[^>]*src="[^"]*${name}"[^>]*></script>\\s*`), '');
          out = out.replace(new RegExp(`<link rel="modulepreload"[^>]*href="[^"]*${name}"[^>]*>\\s*`), '');
        }
        // asset URLs are written relative to the chunk (assets/); a classic script has no import.meta
        const assetDir = isEnglishPage(ctx.filename) ? '../assets/' : './assets/';
        const code = target.code
          .replace(/import\.meta\.url/g, `new URL(${JSON.stringify(assetDir)}, document.baseURI).href`)
          .replace(/<\/script/gi, '<\\/script');
        out = out.replace('</body>', `<script>(()=>{${code}})();</script>\n</body>`);
        return out;
      },
    },
  };
}

/**
 * Content-Security-Policy for the control panel (build only: the dev server needs inline scripts).
 * It talks to api.github.com only, shows the site itself in its preview frame, and runs no inline script.
 */
function adminCsp() {
  const csp = [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    'connect-src https://api.github.com',
    "frame-src 'self'",
    "base-uri 'self'",
    "form-action 'none'",
    "object-src 'none'",
  ].join('; ');
  return {
    name: 'alqafila-admin-csp',
    apply: 'build',
    transformIndexHtml(html, ctx) {
      if (!isAdminPage(ctx.filename)) return html;
      return html.replace('<meta charset="utf-8">', `<meta charset="utf-8">\n  <meta http-equiv="Content-Security-Policy" content="${csp}">`);
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [invitationHtml(), openableFromDisk(), adminCsp()],
  build: {
    target: 'es2020',
    assetsInlineLimit: 0,
    modulePreload: { polyfill: false },
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL('./index.html', import.meta.url)),
        en: fileURLToPath(new URL('./en/index.html', import.meta.url)),
        admin: fileURLToPath(new URL('./admin/index.html', import.meta.url)),
      },
    },
  },
  server: { host: true },
  preview: { host: true },
});
