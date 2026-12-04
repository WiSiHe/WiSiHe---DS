import { cn } from '@wisihe/utils';
import { useState } from 'react';
import { PaintRevealOverlay } from './PaintRevealOverlay';
import type { BrushSettings } from './paintRevealBrush';

interface PaintRevealCanvasProps {
  src: string;
  alt: string;
  /** Width / height of the image, so the stage matches it and nothing is cropped. */
  aspectRatio: number;
  className?: string;
  brush?: BrushSettings;
}

/** Standalone paint-reveal stage: the colour image with a `PaintRevealOverlay` on top. */
export function PaintRevealCanvas({
  src,
  alt,
  aspectRatio,
  className,
  brush,
}: PaintRevealCanvasProps) {
  const [ready, setReady] = useState(false);

  return (
    <div
      className={cn(
        'relative w-full overflow-hidden rounded-lg border border-border bg-surface shadow-lg',
        className,
      )}
      // Fit within 75% of the viewport height without distorting the painting.
      style={{ aspectRatio, maxWidth: `calc(75vh * ${aspectRatio})` }}
    >
      <img
        src={src}
        alt={alt}
        draggable={false}
        className={cn('absolute inset-0 h-full w-full object-cover', !ready && 'grayscale sepia')}
      />
      <PaintRevealOverlay src={src} brush={brush} onReady={() => setReady(true)} />
    </div>
  );
}
