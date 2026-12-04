import { cn } from '@wisihe/utils';
import { useEffect, useRef } from 'react';
import {
  type BrushSettings,
  createEraseBrush,
  createPressureTracker,
  DEFAULT_BRUSH,
} from './paintRevealBrush';

interface PaintRevealOverlayProps {
  /** Image to wash out. No CORS needed: the canvas is only drawn to, never read back. */
  src: string;
  /** Brush settings; changes apply to the next stroke segment without resetting the canvas. */
  brush?: BrushSettings;
  /** Called once the wash is drawn, so the parent can drop any pre-wash placeholder styling. */
  onReady?: () => void;
  className?: string;
}

/**
 * Wash colours: an old-photo sepia ramp from the design tokens (dark umber shadows, cream
 * highlights), read at runtime so the canvas stays in sync with `@wisihe/tokens`.
 */
const SHADOW_TOKEN = '--color-sepia-900';
const HIGHLIGHT_TOKEN = '--color-sepia-100';

function readToken(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

function fillBlend(ctx: CanvasRenderingContext2D, mode: GlobalCompositeOperation, color: string) {
  // A missing token just skips the tint; the wash is still a usable greyscale.
  if (!color) return;
  ctx.globalCompositeOperation = mode;
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
}

/**
 * Paints the "unpainted" wash: a greyscale copy tinted into a shadow → highlight duotone. Done with
 * filters and blend modes rather than pixel reads, so cross-origin images work without CORS.
 */
function drawWash(ctx: CanvasRenderingContext2D, source: HTMLImageElement) {
  const { width, height } = ctx.canvas;
  ctx.globalCompositeOperation = 'source-over';
  ctx.clearRect(0, 0, width, height);
  ctx.filter = 'grayscale(1) contrast(1.05)';
  ctx.drawImage(source, 0, 0, width, height);
  ctx.filter = 'none';
  // multiply caps the whites at the highlight, screen lifts the blacks to the shadow.
  fillBlend(ctx, 'multiply', readToken(HIGHLIGHT_TOKEN));
  fillBlend(ctx, 'screen', readToken(SHADOW_TOKEN));
  // The tint fills are opaque; cut them back to the painting's own alpha so transparent PNGs stay
  // transparent.
  ctx.globalCompositeOperation = 'destination-in';
  ctx.drawImage(source, 0, 0, width, height);
}

/**
 * Absolutely positioned layer that covers the image beneath it with a sepia wash, which the cursor
 * erases with a textured brush to reveal the colour. The parent must be `relative` and show the same
 * image filling the same box (e.g. a frame with the painting's aspect ratio). Mouse and pen paint on
 * hover; touch paints while the finger is down.
 */
export function PaintRevealOverlay({
  src,
  brush: brushSettings = DEFAULT_BRUSH,
  onReady,
  className,
}: PaintRevealOverlayProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const ringRef = useRef<HTMLDivElement>(null);
  const settingsRef = useRef(brushSettings);
  const onReadyRef = useRef(onReady);

  useEffect(() => {
    settingsRef.current = brushSettings;
    onReadyRef.current = onReady;
  }, [brushSettings, onReady]);

  useEffect(() => {
    const stage = stageRef.current;
    const canvas = canvasRef.current;
    const ring = ringRef.current;
    if (!stage || !canvas || !ring) return;

    let cancelled = false;
    let pixelRatio = 1;
    let paintedWidth = 0;
    let brush: ReturnType<typeof createEraseBrush> | null = null;
    const pressure = createPressureTracker();
    const source = new Image();
    source.decoding = 'async';

    function paintWash() {
      if (!stage || !canvas || !source.naturalWidth) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      pixelRatio = Math.min(window.devicePixelRatio || 1, 1.5);
      paintedWidth = stage.clientWidth;
      canvas.width = Math.max(1, Math.round(stage.clientWidth * pixelRatio));
      canvas.height = Math.max(1, Math.round(stage.clientHeight * pixelRatio));

      drawWash(ctx, source);
      ctx.globalCompositeOperation = 'destination-out';
      brush = createEraseBrush(ctx, { pixelRatio, getSettings: () => settingsRef.current });
      pressure.reset();
      onReadyRef.current?.();
    }

    source.onload = () => {
      if (!cancelled) paintWash();
    };
    source.src = src;

    const resizeObserver = new ResizeObserver(() => {
      // Repainting resets the strokes, so only do it when the width really changed.
      if (brush && Math.abs(stage.clientWidth - paintedWidth) > 1) paintWash();
    });
    resizeObserver.observe(stage);

    function localPoint(event: PointerEvent): [number, number] {
      const rect = stage?.getBoundingClientRect();
      return rect ? [event.clientX - rect.left, event.clientY - rect.top] : [0, 0];
    }

    function endStroke() {
      pressure.reset();
      brush?.lift();
    }

    function paintSample(event: PointerEvent) {
      if (!brush) return;
      const [x, y] = localPoint(event);
      const penPressure = event.pointerType === 'pen' && event.pressure > 0 ? event.pressure : null;
      const touchPressure = event.pointerType === 'touch' ? 0.8 : null;
      const { pressure: p, isNewStroke } = pressure.next(
        {
          x,
          y,
          time: event.timeStamp,
          penPressure: penPressure ?? touchPressure,
        },
        settingsRef.current.speedThinning,
      );
      if (isNewStroke) brush.lift();
      brush.strokeTo(x * pixelRatio, y * pixelRatio, p);
    }

    let touchActive = false;

    function onPointerEnter(event: PointerEvent) {
      if (event.pointerType === 'touch') return;
      stage?.setAttribute('data-painting', 'true');
      endStroke();
    }

    function onPointerLeave() {
      stage?.removeAttribute('data-painting');
      touchActive = false;
      endStroke();
    }

    function onPointerDown(event: PointerEvent) {
      if (event.pointerType !== 'touch') return;
      touchActive = true;
      stage?.setPointerCapture(event.pointerId);
      endStroke();
      paintSample(event);
    }

    function onPointerUp(event: PointerEvent) {
      if (event.pointerType !== 'touch') return;
      touchActive = false;
      endStroke();
    }

    function onPointerMove(event: PointerEvent) {
      if (event.pointerType === 'touch' && !touchActive) return;
      const [x, y] = localPoint(event);
      if (ring) ring.style.transform = `translate(${x}px, ${y}px)`;
      const samples = event.getCoalescedEvents?.() ?? [];
      for (const sample of samples.length > 0 ? samples : [event]) paintSample(sample);
    }

    stage.addEventListener('pointerenter', onPointerEnter);
    stage.addEventListener('pointerleave', onPointerLeave);
    stage.addEventListener('pointerdown', onPointerDown);
    stage.addEventListener('pointerup', onPointerUp);
    stage.addEventListener('pointercancel', onPointerUp);
    stage.addEventListener('pointermove', onPointerMove);

    return () => {
      cancelled = true;
      source.onload = null;
      resizeObserver.disconnect();
      stage.removeEventListener('pointerenter', onPointerEnter);
      stage.removeEventListener('pointerleave', onPointerLeave);
      stage.removeEventListener('pointerdown', onPointerDown);
      stage.removeEventListener('pointerup', onPointerUp);
      stage.removeEventListener('pointercancel', onPointerUp);
      stage.removeEventListener('pointermove', onPointerMove);
    };
  }, [src]);

  const ringSize = brushSettings.maxSize;

  return (
    <div
      ref={stageRef}
      className={cn(
        'group absolute inset-0 touch-none select-none data-[painting=true]:cursor-none',
        className,
      )}
    >
      <canvas ref={canvasRef} className='absolute inset-0 h-full w-full' />
      <div
        ref={ringRef}
        aria-hidden='true'
        className='pointer-events-none absolute top-0 left-0 opacity-0 transition-opacity group-data-[painting=true]:opacity-100'
      >
        <div
          className='rounded-full border border-surface shadow-md'
          style={{
            width: ringSize,
            height: ringSize,
            marginLeft: -ringSize / 2,
            marginTop: -ringSize / 2,
          }}
        />
      </div>
    </div>
  );
}
