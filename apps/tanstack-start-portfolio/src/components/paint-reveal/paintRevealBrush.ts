/**
 * Brush engine for the paint-reveal effect.
 *
 * A washed-out (duotone) copy of the painting sits on a canvas above the full-colour image. Each
 * stroke erases that wash with a textured brush (`destination-out`), so moving the cursor "paints"
 * the colour back in. The brush is two layers: a round tip with a wobbly, ragged edge stamped along
 * the path, masked by scattered grain stamps so the mark reads as bristles and dry paint rather than
 * a clean eraser. Pressure comes from a pen when there is one, otherwise from cursor speed: slow
 * strokes lay down wide, opaque paint and fast flicks leave thin, broken marks.
 */

export interface BrushSettings {
  /** Tip diameter at full pressure, in CSS pixels. */
  maxSize: number;
  /** Tip stamp spacing as a fraction of the current tip size. */
  spacing: number;
  /** Grain stamp size as a multiple of the tip size. */
  grain: number;
  /** Grain stamp spacing as a fraction of the grain size. */
  grainSpacing: number;
  /** How far grain stamps scatter sideways from the stroke, as a fraction of the grain size. */
  scatter: number;
  /** Opacity multiplier on each segment; above 1 lets light pressure still lay down solid paint. */
  flow: number;
  /** How much cursor speed thins the stroke (0 = speed has no effect). */
  speedThinning: number;
  /** How much the stroke swells and wanders along its length, so edges are not ruler-straight. */
  wobble: number;
}

export const DEFAULT_BRUSH: BrushSettings = {
  maxSize: 56,
  spacing: 0.05,
  grain: 1.6,
  grainSpacing: 0.25,
  scatter: 0.7,
  flow: 1,
  speedThinning: 0.32,
  wobble: 0.6,
};

export type Rng = () => number;

/** Small seeded PRNG (mulberry32) so the brush textures look the same on every visit. */
export function createRng(seed: number): Rng {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function createCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function context2d(
  canvas: HTMLCanvasElement,
  willReadFrequently = false,
): CanvasRenderingContext2D {
  const ctx = canvas.getContext('2d', { willReadFrequently });
  if (!ctx) throw new Error('2D canvas is not supported');
  return ctx;
}

/** Round tip whose edge wobbles (summed sine harmonics) and breaks up into dry speckles. */
export function createTipTexture(rng: Rng, size = 128): HTMLCanvasElement {
  const canvas = createCanvas(size, size);
  const ctx = context2d(canvas);
  const image = ctx.createImageData(size, size);
  const baseRadius = size * 0.44;
  const harmonics = [0.07, 0.05, 0.035, 0.025, 0.02].map((amp, i) => ({
    freq: i + 2,
    phase: rng() * Math.PI * 2,
    amp: amp * (0.6 + rng() * 0.8),
  }));

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = x - size / 2 + 0.5;
      const dy = y - size / 2 + 0.5;
      const dist = Math.hypot(dx, dy);
      const angle = Math.atan2(dy, dx);
      let wobble = 0;
      for (const h of harmonics) wobble += Math.sin(angle * h.freq + h.phase) * h.amp;
      const radius = baseRadius * (1 + wobble);
      let alpha = clamp((radius - dist) / 1.6 + 0.5, 0, 1);
      if (alpha > 0 && dist > radius * 0.55 && rng() < 0.3 * (dist / radius)) {
        alpha *= rng() * 0.6;
      }
      image.data[(y * size + x) * 4 + 3] = alpha * 255;
    }
  }

  ctx.putImageData(image, 0, 0);
  return canvas;
}

/** Cluster of dots, denser towards the centre, used to break the tip into bristle texture. */
export function createGrainTexture(rng: Rng, size = 96, dots = 1100): HTMLCanvasElement {
  const canvas = createCanvas(size, size);
  const ctx = context2d(canvas);
  ctx.fillStyle = '#000';
  for (let i = 0; i < dots; i++) {
    const angle = rng() * Math.PI * 2;
    const dist = rng() ** 0.62 * size * 0.48;
    ctx.beginPath();
    ctx.arc(
      size / 2 + Math.cos(angle) * dist,
      size / 2 + Math.sin(angle) * dist,
      0.9 + rng() * 2.4,
      0,
      Math.PI * 2,
    );
    ctx.fill();
  }
  return canvas;
}

export interface PointerSample {
  x: number;
  y: number;
  /** Event timestamp in ms. */
  time: number;
  /** Real pen pressure (0–1) when available, otherwise null. */
  penPressure: number | null;
}

interface MotionState {
  x: number;
  y: number;
  time: number;
  pressure: number;
  travel: number;
}

/** A pause longer than this starts a new stroke instead of joining the old one. */
const STROKE_GAP_MS = 280;
const START_PRESSURE = 0.22;

/**
 * Turns pointer samples into a pressure value: pens report their own, a mouse gets a simulated one
 * that rises as the stroke travels (the brush "loads") and drops as the cursor speeds up.
 */
export function createPressureTracker() {
  let state: MotionState | null = null;

  return {
    reset() {
      state = null;
    },
    /** Returns the pressure for this sample, and whether it starts a new stroke. */
    next(
      sample: PointerSample,
      speedThinning = DEFAULT_BRUSH.speedThinning,
    ): { pressure: number; isNewStroke: boolean } {
      if (!state || sample.time - state.time > STROKE_GAP_MS) {
        state = {
          x: sample.x,
          y: sample.y,
          time: sample.time,
          pressure: START_PRESSURE,
          travel: 0,
        };
        return { pressure: START_PRESSURE, isNewStroke: true };
      }
      const dt = Math.max(1, sample.time - state.time);
      const dist = Math.hypot(sample.x - state.x, sample.y - state.y);
      const speed = dist / dt;
      state.travel += dist;
      const loaded = Math.min(1, 0.3 + state.travel / 110);
      const target = sample.penPressure ?? clamp(1.08 - speed * speedThinning, 0.28, 1) * loaded;
      state.pressure += (target - state.pressure) * (sample.penPressure != null ? 1 : 0.3);
      state.x = sample.x;
      state.y = sample.y;
      state.time = sample.time;
      return { pressure: state.pressure, isNewStroke: false };
    },
  };
}

interface StrokeCursor {
  x: number;
  y: number;
  pressure: number;
  tipCarry: number;
  grainCarry: number;
  /** Distance travelled since the stroke began, in canvas pixels; drives the wobble noise. */
  distance: number;
}

/** Smooth 1D value noise in [-1, 1], so wobble drifts along a stroke instead of jittering. */
export function createNoise1D(rng: Rng): (t: number) => number {
  const table = Array.from({ length: 256 }, () => rng() * 2 - 1);
  return t => {
    const i = Math.floor(t);
    const f = t - i;
    const a = table[i & 255] ?? 0;
    const b = table[(i + 1) & 255] ?? 0;
    return a + (b - a) * f * f * (3 - 2 * f);
  };
}

/**
 * Creates a brush that erases from `target` (already set to `destination-out`). Coordinates passed
 * to `strokeTo` are in canvas pixels.
 */
export function createEraseBrush(
  target: CanvasRenderingContext2D,
  options: {
    /** Read on every segment, so settings can change mid-stroke without rebuilding the brush. */
    getSettings?: () => BrushSettings;
    pixelRatio: number;
    seed?: number;
  },
) {
  const getSettings = options.getSettings ?? (() => DEFAULT_BRUSH);
  const rng = createRng(options.seed ?? 11);
  const tip = createTipTexture(rng);
  const grains = [0, 1, 2, 3].map(() => createGrainTexture(rng));
  const swellNoise = createNoise1D(rng);
  const driftNoise = createNoise1D(rng);
  const tipLayer = createCanvas(1, 1);
  const tipCtx = context2d(tipLayer);
  const grainLayer = createCanvas(1, 1);
  const grainCtx = context2d(grainLayer);
  let cursor: StrokeCursor | null = null;

  function lift() {
    cursor = null;
  }

  function strokeTo(x: number, y: number, pressure: number) {
    if (!cursor) {
      cursor = { x, y, pressure, tipCarry: 0, grainCarry: 0, distance: 0 };
      return;
    }

    const settings = getSettings();
    const maxSize = settings.maxSize * options.pixelRatio;
    const { x: fromX, y: fromY, pressure: fromPressure } = cursor;
    const length = Math.hypot(x - fromX, y - fromY);
    if (length < 0.5) {
      cursor.pressure = pressure;
      return;
    }

    // Unit normal to the stroke, for wobbling the tip and scattering grain sideways.
    const nx = -(y - fromY) / length;
    const ny = (x - fromX) / length;

    const tips: Array<{ x: number; y: number; size: number; pressure: number }> = [];
    let along = cursor.tipCarry;
    while (along <= length) {
      const t = along / length;
      const p = fromPressure + (pressure - fromPressure) * t;
      // Noise is sampled by distance in brush widths, so the wobble scales with the brush.
      const travelled = (cursor.distance + along) / maxSize;
      const swell = 1 + swellNoise(travelled * 1.3) * settings.wobble * 0.35;
      const size = Math.max(1, maxSize * p * swell);
      const drift = driftNoise(travelled * 0.9) * settings.wobble * 0.18 * size;
      tips.push({
        x: fromX + (x - fromX) * t + nx * drift,
        y: fromY + (y - fromY) * t + ny * drift,
        size,
        pressure: p,
      });
      along += Math.max(0.6, size * settings.spacing);
    }
    cursor.tipCarry = along - length;
    cursor.distance += length;

    const grainStamps: Array<{ x: number; y: number; size: number }> = [];
    along = cursor.grainCarry;
    while (along <= length) {
      const t = along / length;
      const p = fromPressure + (pressure - fromPressure) * t;
      const size = Math.max(1.5, maxSize * p * settings.grain);
      const offset = (rng() * 2 - 1) * settings.scatter * size * 0.5;
      grainStamps.push({
        x: fromX + (x - fromX) * t + nx * offset,
        y: fromY + (y - fromY) * t + ny * offset,
        size,
      });
      along += Math.max(1, size * settings.grainSpacing);
    }
    cursor.grainCarry = along - length;
    cursor.x = x;
    cursor.y = y;
    cursor.pressure = pressure;

    if (tips.length === 0) return;

    // Draw this segment into a scratch layer the size of its bounding box, mask it with grain, then
    // erase it from the target in one draw.
    let minX = Number.POSITIVE_INFINITY;
    let minY = Number.POSITIVE_INFINITY;
    let maxX = Number.NEGATIVE_INFINITY;
    let maxY = Number.NEGATIVE_INFINITY;
    for (const s of tips) {
      minX = Math.min(minX, s.x - s.size);
      minY = Math.min(minY, s.y - s.size);
      maxX = Math.max(maxX, s.x + s.size);
      maxY = Math.max(maxY, s.y + s.size);
    }
    minX = Math.floor(minX);
    minY = Math.floor(minY);
    const width = Math.ceil(maxX) - minX;
    const height = Math.ceil(maxY) - minY;
    if (width < 2 || height < 2) return;

    // Resizing a canvas clears it, which is what we want for a fresh scratch layer.
    tipLayer.width = width;
    tipLayer.height = height;
    grainLayer.width = width;
    grainLayer.height = height;

    let pressureSum = 0;
    for (const s of tips) {
      tipCtx.drawImage(tip, s.x - minX - s.size / 2, s.y - minY - s.size / 2, s.size, s.size);
      pressureSum += s.pressure;
    }
    for (const g of grainStamps) {
      const texture = grains[Math.floor(rng() * grains.length)] ?? grains[0];
      if (!texture) continue;
      grainCtx.setTransform(1, 0, 0, 1, g.x - minX, g.y - minY);
      grainCtx.rotate(rng() * Math.PI * 2);
      grainCtx.drawImage(texture, -g.size / 2, -g.size / 2, g.size, g.size);
    }
    grainCtx.setTransform(1, 0, 0, 1, 0, 0);

    tipCtx.globalCompositeOperation = 'destination-in';
    tipCtx.drawImage(grainLayer, 0, 0);
    tipCtx.globalCompositeOperation = 'source-over';

    target.globalAlpha = clamp((pressureSum / tips.length) * settings.flow, 0, 1);
    target.drawImage(tipLayer, minX, minY);
    target.globalAlpha = 1;
  }

  return { strokeTo, lift };
}

/** Starting points for the tuning panel on the /paint-reveal test page. */
export const BRUSH_PRESETS: Record<string, BrushSettings> = {
  'Dry bristle': DEFAULT_BRUSH,
  'Wet & soft': {
    maxSize: 80,
    spacing: 0.04,
    grain: 2.4,
    grainSpacing: 0.12,
    scatter: 0.3,
    flow: 1.4,
    speedThinning: 0.18,
    wobble: 0.8,
  },
  Scratchy: {
    maxSize: 44,
    spacing: 0.08,
    grain: 1.1,
    grainSpacing: 0.45,
    scatter: 1.2,
    flow: 0.9,
    speedThinning: 0.5,
    wobble: 0.4,
  },
  'Fine detail': {
    maxSize: 22,
    spacing: 0.05,
    grain: 1.8,
    grainSpacing: 0.2,
    scatter: 0.5,
    flow: 1.2,
    speedThinning: 0.25,
    wobble: 0.3,
  },
};
