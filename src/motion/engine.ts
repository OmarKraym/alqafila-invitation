/**
 * Unified motion engine: ONE state (progress p) drives everything.
 *
 *   p = 0 → section 1, p = 1 → section 2 (p may be fractional while moving)
 *
 * Content swipe, belt drag and pulley rotation all write p through the same
 * drag API; content position, belt displacement and pulley angle are derived
 * from p by the view (see drive.ts). The animation loop runs only while
 * something moves and stops at rest (no idle requestAnimationFrame).
 */

export interface EngineOptions {
  sections: number; // number of sections (2)
  reducedMotion: () => boolean;
  onChange: (p: number) => void; // render
  onSettle?: (index: number) => void; // at rest on a section
}

const SPRING_OMEGA = 15; // rad/s, critically damped → ~0.35 s to settle
const FLICK_VELOCITY = 0.45; // sections per second that counts as a flick
const RUBBER = 0.22; // resistance beyond the first/last section

export class MotionEngine {
  private p = 0;
  private v = 0; // sections per second
  private target: number | null = null;
  private raf = 0;
  private last = 0;
  private dragRaw: number | null = null; // un-damped drag position
  private samples: { t: number; p: number }[] = [];
  private readonly max: number;

  constructor(private readonly opts: EngineOptions) {
    this.max = opts.sections - 1;
  }

  get progress(): number {
    return this.p;
  }

  get active(): number {
    return Math.round(Math.min(this.max, Math.max(0, this.p)));
  }

  get moving(): boolean {
    return this.raf !== 0 || this.dragRaw !== null;
  }

  /* ------------------------------------------------------------ drag */

  /** @param since when the finger went down (performance.now()), so a flick that arrives as one event still has a speed */
  beginDrag(since = performance.now()): void {
    this.stop();
    this.dragRaw = this.p;
    this.samples = [{ t: since, p: this.p }];
  }

  /** Move by dp sections (positive = toward the next section). Reversing direction just works. */
  dragBy(dp: number): void {
    if (this.dragRaw === null) this.beginDrag();
    this.dragRaw! += dp;
    this.p = this.rubber(this.dragRaw!);
    const t = performance.now();
    this.samples.push({ t, p: this.p });
    while (this.samples.length > 2 && t - this.samples[0].t > 100) this.samples.shift();
    this.opts.onChange(this.p);
  }

  /** Release: a flick goes to the next/previous section, otherwise the nearest. */
  endDrag(): void {
    if (this.dragRaw === null) return;
    // speed over the last 100 ms only: a finger that stopped before lifting is not a flick
    const now = performance.now();
    const recent = this.samples.filter((x) => now - x.t <= 100);
    const first = recent[0];
    const lastS = recent[recent.length - 1];
    const dt = recent.length > 1 ? (lastS.t - first.t) / 1000 : 0;
    this.v = dt > 0.008 ? (lastS.p - first.p) / dt : 0;
    this.dragRaw = null;
    let target: number;
    if (Math.abs(this.v) > FLICK_VELOCITY) target = this.v > 0 ? Math.floor(this.p) + 1 : Math.ceil(this.p) - 1;
    else target = Math.round(this.p);
    this.springTo(this.clamp(target));
  }

  /** Touch cancelled by the browser or the system: return to the nearest section. */
  cancelDrag(): void {
    if (this.dragRaw === null) return;
    this.dragRaw = null;
    this.v = 0;
    this.springTo(this.clamp(Math.round(this.p)));
  }

  goTo(index: number): void {
    this.v = 0;
    this.springTo(this.clamp(index));
  }

  /** Place without animation (initial deep link). */
  jumpTo(index: number): void {
    this.stop();
    this.dragRaw = null;
    this.v = 0;
    this.p = this.clamp(index);
    this.opts.onChange(this.p);
    this.settle();
  }

  /** Re-render at the current state (after a resize). */
  refresh(): void {
    this.opts.onChange(this.p);
  }

  /* ------------------------------------------------------------ internals */

  private clamp(i: number): number {
    return Math.min(this.max, Math.max(0, i));
  }

  private rubber(raw: number): number {
    if (raw < 0) return -RUBBER * (1 - 1 / (1 - raw * 3));
    if (raw > this.max) return this.max + RUBBER * (1 - 1 / (1 + (raw - this.max) * 3));
    return raw;
  }

  private springTo(target: number): void {
    this.target = target;
    if (this.opts.reducedMotion()) {
      this.p = target;
      this.v = 0;
      this.opts.onChange(this.p);
      this.settle();
      return;
    }
    if (!this.raf) {
      this.last = performance.now();
      this.raf = requestAnimationFrame(this.tick);
    }
  }

  private tick = (now: number): void => {
    const dt = Math.min(1 / 30, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    const t = this.target ?? this.p;
    const a = -SPRING_OMEGA * SPRING_OMEGA * (this.p - t) - 2 * SPRING_OMEGA * this.v;
    this.v += a * dt;
    this.p += this.v * dt;
    if (Math.abs(this.p - t) < 1e-4 && Math.abs(this.v) < 1e-3) {
      this.p = t;
      this.v = 0;
      this.opts.onChange(this.p);
      this.raf = 0;
      this.settle();
      return;
    }
    this.opts.onChange(this.p);
    this.raf = requestAnimationFrame(this.tick);
  };

  private settle(): void {
    this.target = null;
    this.opts.onSettle?.(this.active);
  }

  private stop(): void {
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.target = null;
  }
}
