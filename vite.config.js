import { defineConfig } from 'vite';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { renderPage, renderTitle } from './src/render/page.js';
import content from './src/content.js';

/**
 * The page text is rendered into index.html at build time, so it shows
 * before any JavaScript runs.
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

function invitationHtml() {
  return {
    name: 'alqafila-render-invitation',
    async transformIndexHtml(html, ctx) {
      const data = await loadContent();
      const mode = process.env.INVITE_MODE || (ctx.server ? 'preview' : 'public');
      return html
        .replace(/<!--app-->[\s\S]*?<!--\/template-note-->/, renderPage(data, { mode }))
        .replace(/<title data-title>[^<]*<\/title>/, `<title>${renderTitle(data)}</title>`);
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
        let out = html.replace(/\s+crossorigin(="[^"]*")?/g, '');
        for (const [file, chunk] of Object.entries(ctx.bundle || {})) {
          if (chunk.type !== 'chunk' || !chunk.isEntry) continue;
          if (/^\s*(import|export)\s/m.test(chunk.code)) continue; // keep real modules as they are
          const tag = new RegExp(`<script type="module"[^>]*src="[^"]*${file.split('/').pop()}"[^>]*></script>\\s*`);
          out = out.replace(tag, '');
          const code = chunk.code.replace(/<\/script/gi, '<\\/script');
          out = out.replace('</body>', `<script>(()=>{${code}})();</script>\n</body>`);
          delete ctx.bundle[file];
        }
        return out;
      },
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [invitationHtml(), openableFromDisk()],
  build: { target: 'es2020', assetsInlineLimit: 0 },
  server: { host: true },
  preview: { host: true },
});
