import React, { useCallback, useId, useRef, useState } from 'react';
import { canvasFont, fontSizes } from '../../theme';
import Popover from '../../components/Popover';
import { useCanvas, type CanvasSetup, type Palette } from '../../shared/useCanvas';
import { useElementSize } from '../../shared/useElementSize';
import { midiToNoteName } from '../../utils/midi';

/** Where things are in a plot. */
export interface PlotGeometry {
  width: number;
  /** Around the plot: the values, the chosen note above it and the octaves below it. */
  margin: { left: number; right: number; top: number; bottom: number };
  plotW: number;
  plotH: number;
  /** The lower edge of the plot. */
  bottom: number;
  xOf: (note: number) => number;
  /** Px the caption takes, with the note under or beside it. */
  captionHeight: number;
  /** Px between two keys. */
  step: number;
}

export interface Point { x: number; y: number }

interface PlotFrameProps {
  keyMin: number;
  keyMax: number;
  /** Width of the value labels. */
  left: number;
  selectedMidi: number | null;
  onSelect: (midi: number) => void;
  /** Draws what lies under the chosen note's line; what it returns is drawn over it. Keep it stable. */
  draw: (ctx: CanvasRenderingContext2D, palette: Palette, at: PlotGeometry) => () => void;
  /** What the axis measures, said in the plot. */
  caption: React.ReactNode;
  /** A sentence after the caption; it wraps under it where there is no room beside. */
  note?: string | null;
  /** The panel of the (i) beside it. */
  about: React.ReactNode;
  /** Name of the graph for a screen reader, and what it says of the chosen note. */
  label: string;
  valueText: string;
  /** What is said of the note under the mouse; null for nothing. */
  tooltip: (midi: number) => React.ReactNode;
  /** Where the chosen note's name stands and the point it points at, instead of a line over the whole height. Keep it stable. */
  tagY?: (midi: number, at: PlotGeometry) => { tag: number; point: number };
  onPress?: (point: Point, at: PlotGeometry) => void;
  /** The mouse moved over the plot, or left it (null). */
  onHover?: (point: Point | null, at: PlotGeometry) => void;
  className?: string;
  /** Said over an empty plot. */
  children?: React.ReactNode;
}

const keySteps: Record<string, number> = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageDown: -12, PageUp: 12, Home: -200, End: 200 };

/**
 * What every graph on Compare shares: the keys along the bottom, the chosen note, and picking one by pointing, dragging
 * or the arrow keys. It takes the size of its box.
 */
const PlotFrame: React.FC<PlotFrameProps> = ({ keyMin, keyMax, left, selectedMidi, onSelect, draw, caption, note = null, about, label, valueText, tooltip, tagY, onPress, onHover, className = '', children }) => {
  const boxRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const box = useElementSize(boxRef);
  const captionRef = useRef<HTMLDivElement>(null);
  const captionHeight = useElementSize(captionRef).height;
  const noteId = useId();
  const width = Math.max(280, box.width);
  const height = box.height || 400;
  const [hover, setHover] = useState<{ midi: number; x: number } | null>(null);

  const geometry = useCallback((): PlotGeometry => {
    const margin = { left, right: 12, top: 26, bottom: 24 };
    const plotW = width - margin.left - margin.right;
    const plotH = height - margin.top - margin.bottom;
    const keys = Math.max(1, keyMax - keyMin);
    return { width, margin, plotW, plotH, captionHeight, bottom: margin.top + plotH, step: plotW / keys, xOf: (m) => margin.left + ((m - keyMin) / keys) * plotW };
  }, [left, width, height, captionHeight, keyMin, keyMax]);

  const setup = useCallback<CanvasSetup>(({ ctx, palette }) => {
    const at = geometry();
    const { margin, xOf, bottom } = at;
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = palette.page;
    ctx.fillRect(0, 0, width, height);
    ctx.font = canvasFont(fontSizes.label);
    ctx.textBaseline = 'middle';

    // Dotted at every C, with its name below.
    ctx.lineWidth = 1;
    ctx.setLineDash([1, 4]);
    ctx.strokeStyle = palette.grid;
    ctx.beginPath();
    for (let m = keyMin; m <= keyMax; m++) if (m % 12 === 0) { const x = Math.round(xOf(m)) + 0.5; ctx.moveTo(x, margin.top); ctx.lineTo(x, bottom); }
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = palette.inkSoft;
    ctx.textAlign = 'center';
    for (let m = keyMin; m <= keyMax; m++) if (m % 12 === 0) ctx.fillText(midiToNoteName(m), xOf(m), bottom + 12);

    const over = draw(ctx, palette, at);

    // The selected note: a line with its name, or its name alone.
    if (selectedMidi !== null && selectedMidi >= keyMin && selectedMidi <= keyMax) {
      const x = Math.round(xOf(selectedMidi)) + 0.5;
      ctx.strokeStyle = palette.ink;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([]);
      const own = tagY?.(selectedMidi, at);
      const y = own ? own.tag : margin.top;
      if (!own) { ctx.beginPath(); ctx.moveTo(x, margin.top); ctx.lineTo(x, bottom); ctx.stroke(); }
      const name = midiToNoteName(selectedMidi);
      ctx.font = canvasFont(fontSizes.label, 700);
      const tw = ctx.measureText(name).width + 14;
      const tx = Math.min(Math.max(x - tw / 2, margin.left), margin.left + at.plotW - tw);
      ctx.fillStyle = palette.ink;
      ctx.fillRect(tx, y - 22, tw, 20);
      if (own) {
        ctx.beginPath(); ctx.moveTo(x - 5, y - 3); ctx.lineTo(x + 5, y - 3); ctx.lineTo(x, y + 3); ctx.fill();
        if (own.point > y + 6) { ctx.setLineDash([2, 3]); ctx.beginPath(); ctx.moveTo(x, y + 4); ctx.lineTo(x, own.point); ctx.stroke(); ctx.setLineDash([]); }
      }
      ctx.fillStyle = palette.page;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(name, tx + tw / 2, y - 12);
    }
    ctx.font = canvasFont(fontSizes.label);
    ctx.textBaseline = 'middle';
    over();
  }, [width, height, keyMin, keyMax, selectedMidi, geometry, draw, tagY]);
  // Nothing is drawn until the box is measured: a bitmap of a made-up size would be shown stretched for a moment.
  useCanvas(canvasRef, setup, { width: box.width && width, height });

  /** The note under a pointer, or null outside the keys. */
  const at = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const g = geometry();
    const x = e.clientX - rect.left;
    const midi = Math.round(keyMin + ((x - g.margin.left) / g.plotW) * (keyMax - keyMin));
    return { g, point: { x, y: e.clientY - rect.top }, midi: midi >= keyMin && midi <= keyMax ? midi : null };
  };
  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const p = at(e);
    if (p.midi !== null) onSelect(p.midi);
    onPress?.(p.point, p.g);
  };
  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const p = at(e);
    if (e.buttons === 1 && p.midi !== null) onSelect(p.midi);
    // Pointing is for a mouse; a finger picks, and reads under the chart.
    if (e.pointerType !== 'mouse') return;
    onHover?.(p.point, p.g);
    setHover(p.midi === null ? null : { midi: p.midi, x: p.g.xOf(p.midi) });
  };
  const leave = () => { setHover(null); onHover?.(null, geometry()); };
  const onKeyDown = (e: React.KeyboardEvent) => {
    const step = keySteps[e.key];
    if (step === undefined) return;
    e.preventDefault();
    onSelect(selectedMidi === null ? (step > 0 ? keyMin : keyMax) : Math.max(keyMin, Math.min(keyMax, selectedMidi + step)));
  };
  const said = hover && tooltip(hover.midi);

  return (
    // On a wide page the box's own margin is the gap above it.
    <div ref={boxRef} className={`relative w-full h-85 @min-[60rem]:h-auto @min-[60rem]:min-h-50 @min-[60rem]:flex-1 @min-[60rem]:-mt-2 ${className}`}>
      {/* What the axis measures, inside the plot at its top. Only the (i) takes the pointer. */}
      <div ref={captionRef} className="pointer-events-none absolute z-1 has-[[role=dialog]]:z-20 flex flex-wrap items-center gap-x-2 text-sm text-ink-soft" style={{ left: left + 4, right: 0, top: 30 }}>
        <span className="flex items-center gap-2">
          <span aria-hidden="true" className="bg-page px-1">{caption}</span>
          <span className="pointer-events-auto rounded-full bg-page text-ink">
            <Popover label="About this chart">{about}</Popover>
          </span>
        </span>
        {note && <span id={noteId} className="bg-page px-1 text-ink">{note}</span>}
      </div>
      <canvas
        ref={canvasRef}
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-describedby={note ? noteId : undefined}
        aria-valuemin={keyMin}
        aria-valuemax={keyMax}
        aria-valuenow={selectedMidi ?? keyMin}
        aria-valuetext={valueText}
        className="absolute inset-0 rounded-control cursor-crosshair touch-pan-y"
        style={{ width, height }}
        onKeyDown={onKeyDown}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerLeave={leave}
      />
      {children}
      {hover && said && (
        <div role="tooltip" className="surface pointer-events-none absolute z-10 px-3 py-2 text-sm w-64" style={{ left: Math.min(Math.max(hover.x + 16, 0), Math.max(0, width - 260)), top: 26 }}>
          {said}
        </div>
      )}
    </div>
  );
};

export default PlotFrame;
