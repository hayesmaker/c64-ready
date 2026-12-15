import { beforeEach, describe, expect, it, vi } from 'vitest';
import FrameStats from '../../src/player/frame-stats';
import CanvasRenderer from '../../src/player/canvas-renderer';

function makeCanvas(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.id = 'c64-screen';
  document.body.appendChild(canvas);
  return canvas;
}

describe('FrameStats', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    document.body.innerHTML = '';
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      putImageData: vi.fn(),
      clearRect: vi.fn(),
      fillRect: vi.fn(),
      fillStyle: '',
    } as unknown as CanvasRenderingContext2D);
  });

  it('shows and hides an overlay next to the canvas', () => {
    const canvas = makeCanvas();
    const stats = new FrameStats(canvas);

    stats.show();
    expect(stats.visible).toBe(true);
    expect(canvas.nextElementSibling?.classList.contains('c64-frame-stats')).toBe(true);
    expect(document.querySelector('style[data-c64-frame-stats]')).not.toBeNull();

    stats.hide();
    expect(stats.visible).toBe(false);
    expect(document.querySelector('.c64-frame-stats')).toBeNull();
  });

  it('averages ticks into a snapshot every half second', () => {
    const stats = new FrameStats(makeCanvas());
    stats.show();

    // 60 Hz ticks drawing a C64 frame 5 times out of 6 (PAL 50 Hz on a 60 Hz display)
    let now = 1000;
    stats.record(0, 5, 1, now);
    for (let i = 1; i <= 30; i++) {
      now += 1000 / 60;
      stats.record(1000 / 60, 6, i % 6 === 0 ? 0 : 1, now);
    }

    const s = stats.getSnapshot()!;
    expect(s.fps).toBeCloseTo(62, 0);
    expect(s.emuFps).toBeCloseTo(52, 0);
    expect(s.frameMs).toBeCloseTo(16.67, 1);
    expect(s.worstFrameMs).toBeCloseTo(16.67, 1);
    expect(s.workMs).toBeCloseTo(6, 0);
    expect(document.querySelector('.c64-frame-stats')?.textContent).toContain('fps');
  });

  it('reports the worst frame in the window', () => {
    const stats = new FrameStats(makeCanvas());
    stats.show();
    stats.record(16, 1, 1, 100);
    stats.record(48, 1, 1, 148);
    stats.record(16, 1, 1, 700);
    expect(stats.getSnapshot()?.worstFrameMs).toBe(48);
  });
});

describe('CanvasRenderer frame stats', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    document.body.innerHTML = '';
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      putImageData: vi.fn(),
      clearRect: vi.fn(),
      fillRect: vi.fn(),
      fillStyle: '',
    } as unknown as CanvasRenderingContext2D);
  });

  it('is hidden by default and toggles with setStatsVisible', () => {
    makeCanvas();
    const renderer = new CanvasRenderer('c64-screen');
    expect(renderer.statsVisible).toBe(false);
    expect(renderer.getFrameStats()).toBeNull();

    renderer.setStatsVisible(true);
    expect(renderer.statsVisible).toBe(true);
    expect(document.querySelector('.c64-frame-stats')).not.toBeNull();

    renderer.setStatsVisible(false);
    expect(renderer.statsVisible).toBe(false);
    expect(document.querySelector('.c64-frame-stats')).toBeNull();
  });

  it('can start visible via the showStats option', () => {
    makeCanvas();
    const renderer = new CanvasRenderer('c64-screen', { showStats: true });
    expect(renderer.statsVisible).toBe(true);
  });

  it('measures ticks while attached and still passes the rAF delta to the emulator', () => {
    makeCanvas();
    let rafCallback: ((time: number) => void) | null = null;
    vi.stubGlobal('requestAnimationFrame', vi.fn((cb: (time: number) => void) => {
      rafCallback = cb;
      return 1;
    }));
    vi.stubGlobal('cancelAnimationFrame', vi.fn());

    let clock = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => clock);

    const renderer = new CanvasRenderer('c64-screen', { showStats: true });
    const emulator = {
      onFrame: undefined as undefined | ((f: unknown) => void),
      tick: vi.fn(() => {
        clock += 4; // 4 ms of work per tick
        emulator.onFrame?.({ width: 2, height: 2, data: new Uint8Array(16), timestamp: 1 });
      }),
    };
    renderer.attachTo(emulator as any);

    for (let t = 0; t <= 600; t += 20) {
      clock = 1000 + t;
      rafCallback!(1000 + t);
    }

    expect(emulator.tick).toHaveBeenLastCalledWith(20);
    const s = renderer.getFrameStats()!;
    expect(s.workMs).toBeCloseTo(4, 5);
    expect(s.frameMs).toBeCloseTo(20, 5);
    expect(s.emuFps).toBeCloseTo(s.fps, 5);
  });
});
