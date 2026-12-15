/**
 * FrameStats — an on-screen frame-rate / frame-time meter for the browser player.
 *
 * For every requestAnimationFrame tick it records:
 *   - the browser frame interval (ms since the previous tick),
 *   - the main-thread work done in that tick (emulation + drawing),
 *   - whether the emulator produced a new C64 frame in that tick.
 *
 * The overlay shows browser FPS, C64 frames per second, average / worst frame
 * time and average work time, plus a scrolling graph of the most recent ticks.
 * Graph bars are frame intervals (green ≤ 20 ms, amber ≤ 34 ms, red above);
 * the lighter part at the bottom of each bar is the work time; a dark gap at
 * the top marks ticks that drew no new C64 frame (e.g. PAL 50 Hz on 60 Hz).
 */

export interface FrameStatsSnapshot {
  /** Browser animation frames per second */
  fps: number;
  /** New C64 frames drawn per second */
  emuFps: number;
  /** Average browser frame interval in ms */
  frameMs: number;
  /** Longest browser frame interval in ms */
  worstFrameMs: number;
  /** Average main-thread work per tick (emulation + drawing) in ms */
  workMs: number;
}

export const FRAME_STATS_HISTORY = 120;
const GRAPH_HEIGHT = 40;
/** Frame intervals at or above this fill the graph */
const GRAPH_MAX_MS = 50;
const TEXT_UPDATE_MS = 500;

const css = `
.c64-frame-stats {
  position: absolute;
  z-index: 20;
  pointer-events: none;
  padding: 4px 6px 5px;
  background: rgba(0, 0, 0, 0.72);
  border: 1px solid rgba(255, 255, 255, 0.18);
  border-radius: 4px;
  font: 11px/1.35 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  color: #d8ffd8;
  white-space: pre;
}
.c64-frame-stats canvas {
  display: block;
  width: ${FRAME_STATS_HISTORY * 1.5}px;
  height: ${GRAPH_HEIGHT * 1.5}px;
  margin-top: 3px;
  image-rendering: pixelated;
}
`;

const COLOR_OK = '#3fcf5f';
const COLOR_SLOW = '#f0b429';
const COLOR_BAD = '#ef4444';
const COLOR_WORK = 'rgba(255, 255, 255, 0.55)';
const COLOR_NO_FRAME = 'rgba(0, 0, 0, 0.85)';
const COLOR_GUIDE = 'rgba(255, 255, 255, 0.22)';

function barColor(intervalMs: number): string {
  if (intervalMs <= 20) return COLOR_OK;
  if (intervalMs <= 34) return COLOR_SLOW;
  return COLOR_BAD;
}

function msToY(ms: number): number {
  return GRAPH_HEIGHT - Math.round((Math.min(ms, GRAPH_MAX_MS) / GRAPH_MAX_MS) * GRAPH_HEIGHT);
}

export default class FrameStats {
  private readonly intervals = new Float32Array(FRAME_STATS_HISTORY);
  private readonly work = new Float32Array(FRAME_STATS_HISTORY);
  private readonly drewFrame = new Uint8Array(FRAME_STATS_HISTORY);
  private head = 0;
  private count = 0;

  // Totals since the last text update
  private windowStart = 0;
  private windowTicks = 0;
  private windowEmuFrames = 0;
  private windowIntervalSum = 0;
  private windowIntervalCount = 0;
  private windowWorst = 0;
  private windowWorkSum = 0;

  private snapshot: FrameStatsSnapshot | null = null;

  private el: HTMLDivElement | null = null;
  private textEl: HTMLDivElement | null = null;
  private graphCtx: CanvasRenderingContext2D | null = null;

  private readonly target: HTMLCanvasElement;

  constructor(target: HTMLCanvasElement) {
    this.target = target;
  }

  get visible(): boolean {
    return this.el !== null;
  }

  /** Latest averaged figures (updated twice a second), or null before the first update */
  getSnapshot(): FrameStatsSnapshot | null {
    return this.snapshot;
  }

  show(): void {
    if (this.el) return;
    if (!document.querySelector('style[data-c64-frame-stats]')) {
      const style = document.createElement('style');
      style.setAttribute('data-c64-frame-stats', '');
      style.textContent = css;
      document.head.appendChild(style);
    }

    const el = document.createElement('div');
    el.className = 'c64-frame-stats';
    el.setAttribute('aria-hidden', 'true');

    const text = document.createElement('div');
    text.textContent = 'measuring…';

    const graph = document.createElement('canvas');
    graph.width = FRAME_STATS_HISTORY;
    graph.height = GRAPH_HEIGHT;

    el.appendChild(text);
    el.appendChild(graph);
    this.target.insertAdjacentElement('afterend', el);

    this.el = el;
    this.textEl = text;
    this.graphCtx = graph.getContext('2d');
    this.reset();
    this.place();
  }

  hide(): void {
    this.el?.remove();
    this.el = null;
    this.textEl = null;
    this.graphCtx = null;
  }

  /** Forget the recorded history, e.g. after the frame loop was paused */
  reset(): void {
    this.head = 0;
    this.count = 0;
    this.snapshot = null;
    this.resetWindow(0);
  }

  /**
   * Record one animation-frame tick.
   * @param intervalMs - time since the previous tick (0 for the first tick after attaching)
   * @param workMs - main-thread time spent emulating and drawing in this tick
   * @param emuFrames - new C64 frames drawn in this tick
   * @param now - current time in ms (performance.now())
   */
  record(intervalMs: number, workMs: number, emuFrames: number, now: number): void {
    if (this.windowStart === 0) this.windowStart = now;

    // The first tick after attaching has no interval to report
    if (intervalMs > 0) {
      this.intervals[this.head] = intervalMs;
      this.work[this.head] = workMs;
      this.drewFrame[this.head] = emuFrames > 0 ? 1 : 0;
      this.head = (this.head + 1) % FRAME_STATS_HISTORY;
      this.count = Math.min(this.count + 1, FRAME_STATS_HISTORY);

      this.windowIntervalSum += intervalMs;
      this.windowIntervalCount++;
      this.windowWorst = Math.max(this.windowWorst, intervalMs);
    }
    this.windowTicks++;
    this.windowEmuFrames += emuFrames;
    this.windowWorkSum += workMs;

    const elapsed = now - this.windowStart;
    if (elapsed >= TEXT_UPDATE_MS) {
      this.snapshot = {
        fps: (this.windowTicks * 1000) / elapsed,
        emuFps: (this.windowEmuFrames * 1000) / elapsed,
        frameMs: this.windowIntervalCount ? this.windowIntervalSum / this.windowIntervalCount : 0,
        worstFrameMs: this.windowWorst,
        workMs: this.windowTicks ? this.windowWorkSum / this.windowTicks : 0,
      };
      this.resetWindow(now);
      this.updateText();
      this.place();
    }

    this.drawGraph();
  }

  private resetWindow(now: number): void {
    this.windowStart = now;
    this.windowTicks = 0;
    this.windowEmuFrames = 0;
    this.windowIntervalSum = 0;
    this.windowIntervalCount = 0;
    this.windowWorst = 0;
    this.windowWorkSum = 0;
  }

  private updateText(): void {
    const s = this.snapshot;
    if (!this.textEl || !s) return;
    this.textEl.textContent =
      `${s.fps.toFixed(0).padStart(3)} fps   C64 ${s.emuFps.toFixed(1)} fps\n` +
      `frame ${s.frameMs.toFixed(1)} ms (max ${s.worstFrameMs.toFixed(1)})\n` +
      `work  ${s.workMs.toFixed(1)} ms`;
  }

  /**
   * Pin the overlay to the top-left corner of the picture drawn in the game
   * canvas, allowing for its border, padding and `object-fit: contain`.
   */
  private place(): void {
    if (!this.el) return;
    const t = this.target;
    const s = getComputedStyle(t);
    const padLeft = parseFloat(s.paddingLeft) || 0;
    const padTop = parseFloat(s.paddingTop) || 0;
    const contentW = t.clientWidth - padLeft - (parseFloat(s.paddingRight) || 0);
    const contentH = t.clientHeight - padTop - (parseFloat(s.paddingBottom) || 0);
    let x = t.offsetLeft + t.clientLeft + padLeft;
    let y = t.offsetTop + t.clientTop + padTop;

    if ((s.objectFit === 'contain' || s.objectFit === 'scale-down') && t.width && t.height) {
      const aspect = t.width / t.height;
      if (contentH > 0 && contentW / contentH > aspect) {
        x += (contentW - contentH * aspect) / 2;
      } else if (contentW > 0) {
        y += (contentH - contentW / aspect) / 2;
      }
    }

    this.el.style.left = `${Math.round(x) + 6}px`;
    this.el.style.top = `${Math.round(y) + 6}px`;
  }

  private drawGraph(): void {
    const ctx = this.graphCtx;
    if (!ctx) return;
    ctx.clearRect(0, 0, FRAME_STATS_HISTORY, GRAPH_HEIGHT);

    // Newest sample at the right edge
    const offset = FRAME_STATS_HISTORY - this.count;
    for (let i = 0; i < this.count; i++) {
      const idx = (this.head - this.count + i + FRAME_STATS_HISTORY) % FRAME_STATS_HISTORY;
      const x = offset + i;
      const interval = this.intervals[idx];
      const top = msToY(interval);
      ctx.fillStyle = barColor(interval);
      ctx.fillRect(x, top, 1, GRAPH_HEIGHT - top);

      const workTop = Math.max(top, msToY(this.work[idx]));
      ctx.fillStyle = COLOR_WORK;
      ctx.fillRect(x, workTop, 1, GRAPH_HEIGHT - workTop);

      if (!this.drewFrame[idx]) {
        ctx.fillStyle = COLOR_NO_FRAME;
        ctx.fillRect(x, top, 1, 2);
      }
    }

    // Guides at 60 fps (16.7 ms) and 30 fps (33.3 ms)
    ctx.fillStyle = COLOR_GUIDE;
    ctx.fillRect(0, msToY(1000 / 60), FRAME_STATS_HISTORY, 1);
    ctx.fillRect(0, msToY(1000 / 30), FRAME_STATS_HISTORY, 1);
  }
}
