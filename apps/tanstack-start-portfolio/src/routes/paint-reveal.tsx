import { createFileRoute, Link, useRouter } from '@tanstack/react-router';
import { Button } from '@wisihe/ui-react';
import { useState } from 'react';
import { BrushTuningPanel } from '@/components/paint-reveal/BrushTuningPanel';
import { PaintRevealCanvas } from '@/components/paint-reveal/PaintRevealCanvas';
import { DEFAULT_BRUSH } from '@/components/paint-reveal/paintRevealBrush';
import { buildHead } from '@/lib/seo';
import { getRandomPainting, type RandomPainting } from '@/server/fns';

export const Route = createFileRoute('/paint-reveal')({
  loader: async () => ({ painting: (await getRandomPainting()) as RandomPainting | null }),
  // Every visit (and every "Another painting") should roll a new painting.
  staleTime: 0,
  head: () =>
    buildHead({
      title: 'Paint reveal | WiSiHe',
      description: 'Experimental brush effect that paints the colour back into a painting.',
      path: '/paint-reveal',
      noIndex: true,
    }),
  component: PaintRevealPage,
});

function PaintRevealPage() {
  const { painting } = Route.useLoaderData();
  const router = useRouter();
  const [resetCount, setResetCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [brush, setBrush] = useState(DEFAULT_BRUSH);

  async function rollPainting() {
    setLoading(true);
    await router.invalidate();
    setLoading(false);
  }

  return (
    <div className='mx-auto w-full max-w-5xl px-4 pt-32 pb-20'>
      <div className='mb-6 flex flex-wrap items-end justify-between gap-4'>
        <div>
          <h1 className='text-2xl font-semibold text-foreground md:text-3xl'>Paint reveal</h1>
          <p className='mt-1 text-sm text-foreground-muted'>
            Move the cursor over the painting to brush its colour back in. Slow strokes lay down
            more paint.
          </p>
        </div>
        <div className='flex gap-2'>
          <Button variant='secondary' size='small' onClick={() => setResetCount(n => n + 1)}>
            Reset
          </Button>
          <Button variant='primary' size='small' onClick={rollPainting} disabled={loading}>
            {loading ? 'Loading…' : 'Another painting'}
          </Button>
        </div>
      </div>

      {painting ? (
        <figure>
          <PaintRevealCanvas
            key={`${painting._id}-${resetCount}`}
            src={painting.url}
            alt={painting.title ?? 'Painting'}
            aspectRatio={painting.aspectRatio}
            className='mx-auto'
            brush={brush}
          />
          <figcaption className='mt-3 text-sm text-foreground-muted'>
            <Link
              to='/paintings/$slug'
              params={{ slug: painting.slug }}
              className='underline underline-offset-4 hover:text-foreground'
            >
              {painting.title ?? 'Untitled'}
            </Link>
          </figcaption>
        </figure>
      ) : (
        <p className='text-foreground-muted'>No paintings found.</p>
      )}

      <BrushTuningPanel value={brush} onChange={setBrush} />
    </div>
  );
}
