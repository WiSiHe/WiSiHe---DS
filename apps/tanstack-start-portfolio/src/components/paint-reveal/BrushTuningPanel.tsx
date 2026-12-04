import { Button } from '@wisihe/ui-react';
import { useState } from 'react';
import { BRUSH_PRESETS, type BrushSettings } from './paintRevealBrush';

interface SliderSpec {
  key: keyof BrushSettings;
  label: string;
  hint: string;
  min: number;
  max: number;
  step: number;
}

const SLIDERS: SliderSpec[] = [
  {
    key: 'maxSize',
    label: 'Size',
    hint: 'Tip diameter at full pressure (px)',
    min: 8,
    max: 160,
    step: 1,
  },
  {
    key: 'flow',
    label: 'Flow',
    hint: 'How much paint each stroke lays down',
    min: 0.2,
    max: 2.5,
    step: 0.05,
  },
  {
    key: 'grain',
    label: 'Grain size',
    hint: 'Bristle texture size vs. tip',
    min: 0.5,
    max: 4,
    step: 0.05,
  },
  {
    key: 'grainSpacing',
    label: 'Grain density',
    hint: 'Lower = denser bristles, smoother paint',
    min: 0.05,
    max: 1,
    step: 0.01,
  },
  {
    key: 'scatter',
    label: 'Scatter',
    hint: 'How far bristles stray from the stroke',
    min: 0,
    max: 2,
    step: 0.05,
  },
  {
    key: 'wobble',
    label: 'Wobble',
    hint: 'How much the stroke swells and wanders along its length',
    min: 0,
    max: 2,
    step: 0.05,
  },
  {
    key: 'speedThinning',
    label: 'Speed thinning',
    hint: 'How much fast strokes thin out',
    min: 0,
    max: 1,
    step: 0.01,
  },
  {
    key: 'spacing',
    label: 'Tip spacing',
    hint: 'Gap between tip stamps',
    min: 0.02,
    max: 0.5,
    step: 0.01,
  },
];

interface BrushTuningPanelProps {
  value: BrushSettings;
  onChange: (next: BrushSettings) => void;
}

/** Sliders and presets for dialling in the paint-reveal brush. Test-page tooling only. */
export function BrushTuningPanel({ value, onChange }: BrushTuningPanelProps) {
  const [copied, setCopied] = useState(false);

  async function copySettings() {
    await navigator.clipboard.writeText(JSON.stringify(value, null, 2));
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  return (
    <section
      aria-labelledby='brush-tuning-heading'
      className='mt-8 rounded-lg border border-border bg-surface p-4 md:p-6'
    >
      <div className='mb-4 flex flex-wrap items-center justify-between gap-3'>
        <h2 id='brush-tuning-heading' className='text-lg font-semibold text-foreground'>
          Brush
        </h2>
        <div className='flex flex-wrap gap-2'>
          {Object.entries(BRUSH_PRESETS).map(([name, preset]) => (
            <Button key={name} variant='secondary' size='small' onClick={() => onChange(preset)}>
              {name}
            </Button>
          ))}
          <Button variant='tertiary' size='small' onClick={copySettings}>
            {copied ? 'Copied' : 'Copy settings'}
          </Button>
        </div>
      </div>
      <div className='grid gap-x-8 gap-y-4 sm:grid-cols-2'>
        {SLIDERS.map(slider => {
          const id = `brush-${slider.key}`;
          return (
            <div key={slider.key}>
              <div className='flex items-baseline justify-between gap-2 text-sm'>
                <label htmlFor={id} className='font-medium text-foreground'>
                  {slider.label}
                </label>
                <output htmlFor={id} className='tabular-nums text-foreground-muted'>
                  {value[slider.key]}
                </output>
              </div>
              <input
                id={id}
                type='range'
                min={slider.min}
                max={slider.max}
                step={slider.step}
                value={value[slider.key]}
                onChange={event =>
                  onChange({ ...value, [slider.key]: Number(event.currentTarget.value) })
                }
                aria-describedby={`${id}-hint`}
                className='mt-1 w-full accent-accent'
              />
              <p id={`${id}-hint`} className='text-xs text-foreground-muted'>
                {slider.hint}
              </p>
            </div>
          );
        })}
      </div>
    </section>
  );
}
