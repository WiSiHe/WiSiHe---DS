// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import type { PaintingDetailData } from '@/server/fns';
import { PaintingDetailView } from './PaintingDetailView';

// Renders the real painting detail view. The paint-reveal wash (sepia canvas the cursor paints
// colour back into) is a desktop hover effect: it must never cover the painting on touch screens,
// and never sit on top of the NSFW blur (it would show the artwork unblurred).
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, to }: { children?: React.ReactNode; to?: string }) => (
    <a href={to}>{children}</a>
  ),
}));
vi.mock('@/components/layout/RouterLink', () => ({
  RouterLink: ({ children, href }: { children?: React.ReactNode; href?: string }) => (
    <a href={href}>{children}</a>
  ),
}));
vi.mock('@/server/engagement', () => ({
  incrementPaintingView: () => Promise.resolve({ success: false }),
  incrementPaintingLike: () => Promise.resolve({ success: false }),
  removePaintingLike: () => Promise.resolve({ success: false }),
  incrementProjectLike: () => Promise.resolve({ success: false }),
  removeProjectLike: () => Promise.resolve({ success: false }),
  incrementVideoLike: () => Promise.resolve({ success: false }),
  removeVideoLike: () => Promise.resolve({ success: false }),
  incrementPhotographyLike: () => Promise.resolve({ success: false }),
  removePhotographyLike: () => Promise.resolve({ success: false }),
  incrementProjectView: () => Promise.resolve({ success: false }),
  incrementVideoView: () => Promise.resolve({ success: false }),
  incrementPhotographyView: () => Promise.resolve({ success: false }),
  incrementRecipeView: () => Promise.resolve({ success: false }),
  rateRecipe: () => Promise.resolve({ success: false }),
}));
vi.mock('@/lib/analytics/posthog', () => ({
  AnalyticsEvent: {},
  trackEvent: () => {},
}));

let container: HTMLDivElement | null = null;
let root: Root | null = null;

function stubPointer(finePointerHover: boolean) {
  vi.stubGlobal(
    'matchMedia',
    (query: string) =>
      ({
        matches: query.includes('hover: hover') ? finePointerHover : false,
        media: query,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
      }) as unknown as MediaQueryList,
  );
}

class NoopObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
  takeRecords() {
    return [];
  }
}

const painting: PaintingDetailData = {
  _id: 'painting-1',
  slug: 'skeleton-warriors',
  title: 'Skeleton Warriors',
  description: '',
  paintedAt: '2016-07-06',
  images: [
    {
      url: '/skeleton.jpg',
      srcSet: undefined,
      thumbUrl: '/skeleton-thumb.jpg',
      glowUrl: '/skeleton-glow.jpg',
      lqip: null,
      aspectRatio: 1.6,
      width: 1920,
      height: 1190,
      hasAlpha: false,
    },
  ] as PaintingDetailData['images'],
  tags: [],
  tagsV2: [],
  video: null,
  redbubbleUrl: null,
  gelatoUrl: null,
  format: 'landscape',
  viewsCount: 0,
  likesCount: 0,
  isNSFW: false,
  isFanArt: false,
  relatedPaintings: [],
};

function renderDetail(overrides: Partial<PaintingDetailData> = {}) {
  vi.stubGlobal('ResizeObserver', NoopObserver);
  vi.stubGlobal('IntersectionObserver', NoopObserver);
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  act(() => {
    root?.render(<PaintingDetailView painting={{ ...painting, ...overrides }} />);
  });
  const toggle = [...container.querySelectorAll('button')].find(b =>
    /full colour/i.test(b.textContent ?? ''),
  );
  return { canvas: container.querySelector('canvas'), toggle };
}

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  container = null;
  root = null;
  vi.unstubAllGlobals();
});

describe('PaintingDetailView paint reveal', () => {
  it('covers the painting with the paint-reveal wash on a fine-pointer (desktop) device', () => {
    stubPointer(true);
    const { canvas, toggle } = renderDetail();
    expect(canvas).not.toBeNull();
    expect(toggle).toBeDefined();
  });

  it('never washes the painting on touch screens', () => {
    stubPointer(false);
    const { canvas, toggle } = renderDetail();
    expect(canvas).toBeNull();
    expect(toggle).toBeUndefined();
  });

  it('does not put the wash over the NSFW blur', () => {
    stubPointer(true);
    const { canvas, toggle } = renderDetail({ isNSFW: true });
    expect(canvas).toBeNull();
    expect(toggle).toBeUndefined();
  });
});
