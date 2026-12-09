/**
 * Control-panel preview. The panel opens the real page in a frame with ?preview and
 * leaves the draft page (rendered by src/render/page.js) on window.__alqafilaPreview.
 * Only a parent on the same origin can be read: from any other site the access throws
 * and the page stays as published. Runs before the countdown and the drive start.
 */
try {
  if (/[?&]preview(&|=|$)/.test(location.search) && window.parent !== window) {
    const draft = window.parent.__alqafilaPreview; // throws on another origin
    if (draft && typeof draft.html === 'string') {
      for (const node of [...document.body.children]) if (node.tagName !== 'SCRIPT') node.remove();
      document.body.insertAdjacentHTML('afterbegin', draft.html);
      document.documentElement.dataset.preview = draft.mode || 'public';
      if (draft.title) document.title = draft.title;
    }
  }
} catch {
  /* another origin: no preview */
}
