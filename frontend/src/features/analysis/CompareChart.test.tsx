import { describe, it, expect, vi, afterEach } from 'vitest';
import type { ComponentProps } from 'react';
import { render } from '@testing-library/react';
import CompareChart from './CompareChart';
import { readPalette } from '../../theme';

/** A canvas that remembers the texts written and the colour and x of each place a line starts. */
function recordCanvas() {
  // A measured box, wide enough for the end names and so for the right margin that holds them: nothing is drawn without one.
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(1000);
  const texts: string[] = [];
  const starts: { x: number; color: unknown; width: unknown }[] = [];
  const state: Record<string, unknown> = {
    fillText: (t: string) => texts.push(t),
    moveTo: (x: number) => starts.push({ x, color: state.strokeStyle, width: state.lineWidth }),
    measureText: () => ({ width: 0 }),
  };
  const ctx = new Proxy(state, { get: (t, k: string) => (k in t ? t[k] : () => {}) });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as never);
  return { texts, starts };
}

const flat = (id: string, low: number) => ({ id, values: { 60: low, 61: 0 } });
const chart = (props: Partial<ComponentProps<typeof CompareChart>>) => (
  <CompareChart keyMin={60} keyMax={64} series={[]} followed={null} forward={null} onPoint={() => {}} onPick={() => {}}
    states={{}} selectedMidi={null} onSelect={() => {}} {...props} />
);

afterEach(() => vi.restoreAllMocks());

describe('CompareChart', () => {
  it('draws the followed curve in ink and the others grey, the one brought forward in ink too', () => {
    const { starts } = recordCanvas();
    const p = readPalette();
    const series = [flat('modelled_b', -10), flat('railsback_pfd', -12)];
    const colorsOfWidth = (width: number) => [...new Set(starts.filter((s) => s.width === width).map((s) => s.color))];
    render(chart({ series, followed: 'railsback_pfd' })).unmount();
    expect(colorsOfWidth(4)).toEqual([p.curve]);       // the fit, recommended but not followed
    expect(colorsOfWidth(1.5)).toContain(p.ink);
    starts.length = 0;
    render(chart({ series, followed: 'modelled_b', forward: 'railsback_pfd' }));
    expect(colorsOfWidth(2.5)).toEqual([p.ink]);
  });

  it('keeps the selected note at one place with nothing, one method or every method drawn', () => {
    const { starts } = recordCanvas();
    const ids = ['modelled_b', 'entropy', 'railsback_pfd'];
    const xs = [[], ['railsback_pfd'], ids].map((drawn) => {
      starts.length = 0;
      render(chart({ series: drawn.map((id) => ({ id, values: { 60: 1 } })), selectedMidi: 62 })).unmount();
      return starts.filter((s) => s.width === 1.5 && s.color === readPalette().ink).pop()!.x;
    });
    expect(new Set(xs).size).toBe(1);
  });

  it('in the close view names at the frame what the axis cuts off', () => {
    const { texts } = recordCanvas();
    const series = [flat('modelled_b', -10), flat('railsback_pfd', -12), flat('entropy_ept', -115)];
    const { rerender } = render(chart({ series }));
    expect(texts.some((t) => / at C4$/.test(t))).toBe(false);
    rerender(chart({ series, close: true }));
    expect(texts).toContain('Entropy Piano Tuner −115 at C4');
  });
});
