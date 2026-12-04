// @vitest-environment jsdom
import { PaintingCardView } from '@wisihe/ui-react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';

// Renders the real ui-react grid card. On touch screens the brush band and title must never
// paint over the painting: not on scroll (the card crossing the middle of the screen) and not
// on tap. Only a fine-pointer hover may reveal it.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement | null = null;
let root: Root | null = null;

function stubPointer(finePointerHover: boolean) {
  vi.stubGlobal(
    'matchMedia',
    (query: string) =>
      ({
        matches: query.includes('hover: hover') ? finePointerHover : false,
        media: query,
        addEventListener: () => {},
        removeEventListener: () => {},
      }) as unknown as MediaQueryList,
  );
}

// Every observed card reports that it sits in the middle of the viewport, as it does while scrolling.
class AlwaysIntersectingObserver {
  constructor(private readonly callback: IntersectionObserverCallback) {}
  observe(target: Element) {
    this.callback(
      [{ isIntersecting: true, target } as IntersectionObserverEntry],
      this as unknown as IntersectionObserver,
    );
  }
  unobserve() {}
  disconnect() {}
  takeRecords() {
    return [];
  }
}

function renderCard() {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  act(() => {
    root?.render(
      <PaintingCardView
        title='Smirk'
        href='/paintings/smirk'
        imageSrc='/smirk.jpg'
        paintedAt='2024'
      />,
    );
  });
  const wrap = container.querySelector('[data-brush-active]');
  if (!wrap) throw new Error('brush reveal wrapper not rendered');
  return wrap;
}

function pointerEnter(el: Element) {
  act(() => {
    el.dispatchEvent(
      new MouseEvent('pointerover', { bubbles: true, relatedTarget: document.body }),
    );
  });
}

beforeEach(() => {
  vi.stubGlobal('IntersectionObserver', AlwaysIntersectingObserver);
});

afterEach(() => {
  if (root) act(() => root?.unmount());
  container?.remove();
  root = null;
  container = null;
  vi.unstubAllGlobals();
});

describe('PaintingCardView brush reveal on touch screens', () => {
  it('keeps the painting uncovered while the card scrolls through the middle of the screen', () => {
    stubPointer(false);
    const wrap = renderCard();

    expect(wrap.getAttribute('data-brush-active')).toBe('false');
  });

  it('keeps the painting uncovered when the card is tapped', () => {
    stubPointer(false);
    const wrap = renderCard();
    pointerEnter(wrap);

    expect(wrap.getAttribute('data-brush-active')).toBe('false');
  });

  it('still reveals on fine-pointer hover', () => {
    stubPointer(true);
    const wrap = renderCard();
    pointerEnter(wrap);

    expect(wrap.getAttribute('data-brush-active')).toBe('true');
  });
});
