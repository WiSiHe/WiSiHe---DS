import { describe, expect, it } from 'vite-plus/test';
import { createNoise1D, createPressureTracker, createRng } from './paintRevealBrush';

const sample = (x: number, time: number, penPressure: number | null = null) => ({
  x,
  y: 0,
  time,
  penPressure,
});

describe('createPressureTracker', () => {
  it('starts a light stroke and builds pressure on slow, steady movement', () => {
    const tracker = createPressureTracker();
    const first = tracker.next(sample(0, 0));
    expect(first.isNewStroke).toBe(true);
    let last = first.pressure;
    for (let i = 1; i <= 30; i++) last = tracker.next(sample(i * 8, i * 16)).pressure;
    expect(last).toBeGreaterThan(first.pressure);
    expect(last).toBeGreaterThan(0.8);
  });

  it('thins the stroke when the cursor moves fast', () => {
    const slow = createPressureTracker();
    const fast = createPressureTracker();
    let slowP = 0;
    let fastP = 0;
    for (let i = 0; i <= 30; i++) {
      slowP = slow.next(sample(i * 4, i * 16)).pressure;
      fastP = fast.next(sample(i * 60, i * 16)).pressure;
    }
    expect(fastP).toBeLessThan(slowP);
  });

  it('starts a new stroke after a pause', () => {
    const tracker = createPressureTracker();
    tracker.next(sample(0, 0));
    expect(tracker.next(sample(10, 16)).isNewStroke).toBe(false);
    expect(tracker.next(sample(20, 1000)).isNewStroke).toBe(true);
  });

  it('uses real pen pressure directly', () => {
    const tracker = createPressureTracker();
    tracker.next(sample(0, 0, 0.5));
    expect(tracker.next(sample(10, 16, 0.5)).pressure).toBe(0.5);
  });
});

describe('createRng', () => {
  it('is deterministic per seed and stays in [0, 1)', () => {
    const a = createRng(11);
    const b = createRng(11);
    for (let i = 0; i < 100; i++) {
      const value = a();
      expect(value).toBe(b());
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
  });
});

describe('createNoise1D', () => {
  it('stays in [-1, 1] and changes smoothly, so stroke wobble drifts instead of jittering', () => {
    const noise = createNoise1D(createRng(3));
    let previous = noise(0);
    for (let t = 0.01; t < 20; t += 0.01) {
      const value = noise(t);
      expect(Math.abs(value)).toBeLessThanOrEqual(1);
      expect(Math.abs(value - previous)).toBeLessThan(0.05);
      previous = value;
    }
  });
});
