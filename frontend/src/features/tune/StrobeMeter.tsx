import React, { useCallback, useEffect, useRef } from 'react';
import { useCanvas, type CanvasSetup } from '../../shared/useCanvas';
import { useElementSize } from '../../shared/useElementSize';
import { advanceStrobePhase } from './meterMath';
import type { HeldView } from './verdictHold';

const SECTORS = 12;

/**
 * Turning left when flat and right when sharp, one turn per beat cycle, slower above C6 (MET-01). It stands still in
 * tune, whenever there is no direction, and with reduced motion (the word and the number still tell the state).
 */
const StrobeMeter: React.FC<{ view: HeldView }> = ({ view }) => {
  const box = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const { width, height } = useElementSize(box);
  const size = Math.min(width, height);
  const live = useRef(view);
  const phase = useRef(0);
  useEffect(() => { live.current = view; }, [view]);

  const setup = useCallback<CanvasSetup>(({ ctx, width: W, palette, reducedMotion }) => (_ts, dt) => {
    const v = live.current;
    if (!reducedMotion) phase.current = advanceStrobePhase(phase.current, v.strobeTurns, dt);
    const c = W / 2;
    const r = c - 4;
    ctx.clearRect(0, 0, W, W);
    ctx.fillStyle = palette.ink;
    ctx.globalAlpha = v.marker === 'solid' ? 1 : 0.45;
    const turn = (phase.current * Math.PI) / 180;
    for (let i = 0; i < SECTORS; i++) {
      ctx.beginPath();
      ctx.moveTo(c, c);
      ctx.arc(c, c, r, (i / SECTORS) * Math.PI * 2 + turn, ((i + 0.5) / SECTORS) * Math.PI * 2 + turn);
      ctx.closePath();
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }, []);
  useCanvas(canvasRef, setup, { width: size, height: size, surface: 'field', frameMs: 0 });

  return (
    <div ref={box} className="absolute inset-0 flex items-center justify-center">
      <canvas ref={canvasRef} role="img" aria-label="Strobe: turns left when too low, right when too high, stands still in tune" style={{ width: size, height: size }} />
    </div>
  );
};

export default StrobeMeter;
