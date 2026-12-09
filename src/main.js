/**
 * Small enhancements on top of the server-rendered page.
 * The page works without this file.
 */
import './countdown.js';

// In-page links («احجز موعد زيارة»): move keyboard focus to the target section.
document.addEventListener('click', (e) => {
  const link = e.target.closest('a[href^="#"]');
  if (!link) return;
  const target = document.getElementById(link.getAttribute('href').slice(1));
  if (!target) return;
  // The browser scrolls (smoothly unless reduced motion is on); then focus follows.
  setTimeout(() => target.focus({ preventScroll: true }), 0);
});
