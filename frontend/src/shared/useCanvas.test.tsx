import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, render } from '@testing-library/react';
import { useCallback, useRef } from 'react';
import { useCanvas, FRAME_MS, type CanvasOptions, type CanvasScene } from './useCanvas';
import { readPalette } from '../theme';
import { applyTokens } from '../test/tokens';

const ctx = { setTransform: vi.fn() };
let frames: FrameRequestCallback[];
const run = (ts: number) => frames.splice(0).forEach((f) => f(ts));

beforeEach(() => {
  frames = [];
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as never);
  vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => frames.push(f));
  vi.stubGlobal('cancelAnimationFrame', () => { frames = []; });
  vi.stubGlobal('devicePixelRatio', 2);
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); ctx.setTransform.mockClear(); });

function Probe({ onScene, onFrame, ...options }: CanvasOptions & { onScene: (s: CanvasScene) => void; onFrame?: (ts: number, dt: number) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const setup = useCallback((scene: CanvasScene) => { onScene(scene); return onFrame; }, [onScene, onFrame]);
  useCanvas(ref, setup, options);
  return <canvas ref={ref} />;
}

describe('useCanvas', () => {
  it('sizes the buffer to the pixel ratio and hands over size, colours and the motion preference', () => {
    const onScene = vi.fn();
    const { container } = render(<Probe width={100} height={40} onScene={onScene} />);
    const canvas = container.querySelector('canvas')!;
    expect([canvas.width, canvas.height]).toEqual([200, 80]);
    expect(ctx.setTransform).toHaveBeenCalledWith(2, 0, 0, 2, 0, 0);
    expect(onScene).toHaveBeenCalledWith({ ctx, width: 100, height: 40, palette: readPalette(), reducedMotion: false });
    expect(frames).toHaveLength(0);
  });

  it('sizes the buffer again when the screen changes its pixel ratio under it', async () => {
    let change = () => {};
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: (_: string, f: () => void) => { change = f; }, removeEventListener: () => {} }));
    const { container } = render(<Probe width={100} height={40} onScene={vi.fn()} />);
    vi.stubGlobal('devicePixelRatio', 3);
    await act(async () => change());
    expect(container.querySelector('canvas')!.width).toBe(300);
  });

  it('takes another pixel ratio, and says when less motion is wanted', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    const onScene = vi.fn();
    const { container } = render(<Probe width={100} height={40} pixelRatio={1} onScene={onScene} />);
    expect(container.querySelector('canvas')!.width).toBe(100);
    expect(onScene.mock.calls[0][0]).toMatchObject({ reducedMotion: true });
  });

  it('sets up again with the new colours when the theme changes, on the page and on a field', async () => {
    const root = document.documentElement;
    root.style.setProperty('--color-ink', 'black');
    root.style.setProperty('--color-on-field', 'white');
    const page = vi.fn();
    const field = vi.fn();
    render(<><Probe width={10} height={10} onScene={page} /><Probe width={10} height={10} surface="field" onScene={field} /></>);
    expect(page.mock.lastCall![0].palette.ink).toBe('black');
    expect(field.mock.lastCall![0].palette.ink).toBe('white');
    root.style.setProperty('--color-ink', 'navy');
    await act(async () => { root.dataset.theme = 'test'; });
    expect(page.mock.lastCall![0].palette.ink).toBe('navy');
    applyTokens();
    delete root.dataset.theme;
  });

  it('draws nothing before it has a size', () => {
    const onScene = vi.fn();
    render(<Probe width={0} height={40} onScene={onScene} />);
    expect(onScene).not.toHaveBeenCalled();
  });

  it('paints at most every FRAME_MS, not while the tab is hidden, and stops with the component', () => {
    const onFrame = vi.fn();
    const onScene = vi.fn();
    const { unmount } = render(<Probe width={10} height={10} onScene={onScene} onFrame={onFrame} />);
    run(100);
    run(100 + FRAME_MS - 1);
    run(100 + FRAME_MS);
    expect(onFrame.mock.calls).toEqual([[100, 0], [100 + FRAME_MS, FRAME_MS]]);
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    run(1000);
    expect(onFrame).toHaveBeenCalledTimes(2);
    unmount();
    expect(frames).toHaveLength(0);
  });
});
