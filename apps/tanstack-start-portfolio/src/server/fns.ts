// @ts-nocheck — Sanity CMS payloads include `unknown` media fields that fail
// TanStack Start's ValidateSerializable checks; runtime JSON is fine.
import { createServerFn } from '@tanstack/react-start';
import {
  type AboutQueryResult,
  aboutQuery,
  aboutTravelPhotographyQuery,
  allPresentationsQuery,
  type GetAllProjectsResult,
  type GetPaginatedPaintingsResult,
  getAllProjects,
  getAllRecipes,
  getAllVideos,
  getPaginatedPaintings,
  getPaintingsCount,
  getRecipe,
  type HomeExtrasQueryResult,
  type HomePageQueryResult,
  homeExtrasQuery,
  homePageQuery,
  indexableContentSlugs,
  paintingQuery,
  photographyListQuery,
  photographyQuery,
  presentationQuery,
  projectQuery,
  settingsQuery,
  videoBySlugQuery,
} from '@wisihe/sanity-queries';
import { z } from 'zod';
import { getSanityClientForRequest, urlForImage } from '../lib/sanity';
import { isPreviewEnabled } from '../lib/sanity/draftMode';
import { buildSrcSet } from '../lib/sanityImageSrcSet';

const slugInput = z.object({ slug: z.string().min(1) });

async function fetchSanity(
  request: Request | undefined,
  query: string,
  params?: Record<string, unknown>,
): Promise<T> {
  const sanity = getSanityClientForRequest(request);
  return sanity.fetch(query, params) as Promise<T>;
}

function imageUrl(
  image: Parameters<typeof urlForImage>[0] | null | undefined,
  width = 800,
  height?: number,
): string | null {
  if (!image) return null;
  let builder = urlForImage(image).width(width).auto('format').quality(85);
  if (height) builder = builder.height(height);
  return builder.url();
}

interface RawPaintingImage {
  asset?: { _ref?: string | null } | null;
  width?: number | null;
  height?: number | null;
  lqip?: string | null;
  aspectRatio?: number | null;
  hasAlpha?: boolean | null;
  palette?: Record<string, unknown> | null;
}

interface RawRelatedPainting {
  _id: string;
  slug?: string | null;
  title?: string | null;
  format?: string | null;
  image?: (RawPaintingImage & Parameters<typeof urlForImage>[0]) | null;
}

export type PaintingListItem = GetPaginatedPaintingsResult[number];

export interface PaintingDetailImage {
  url: string;
  srcSet: string | undefined;
  thumbUrl: string;
  /** Small copy used only as the blurred backdrop behind the painting. */
  glowUrl: string;
  lqip: string | null;
  aspectRatio: number;
  width: number | null;
  height: number | null;
  hasAlpha: boolean;
  palette: Record<string, unknown> | null;
  assetRef: string | null;
}

export interface PaintingDetailData {
  _id: string;
  slug: string;
  title: string;
  description: string;
  paintedAt: string;
  images: PaintingDetailImage[];
  tags: string[];
  tagsV2: Array<{ name: string | null }>;
  video: string | null;
  redbubbleUrl: string | null;
  gelatoUrl: string | null;
  format: 'landscape' | 'portrait' | 'square';
  viewsCount: number;
  likesCount: number;
  isNSFW: boolean;
  isFanArt: boolean;
  relatedPaintings: Array<{
    _id: string;
    slug: string;
    title: string;
    format: string | null;
    aspectRatio: number | null;
    imageUrl: string | null;
    lqip: string | null;
  }>;
}

export const getHomeData = createServerFn({ method: 'GET' }).handler(async ({ request }) => {
  const [home, about, extras] = await Promise.all([
    fetchSanity(request, homePageQuery),
    fetchSanity(request, aboutQuery),
    fetchSanity(request, homeExtrasQuery),
  ]);

  return {
    home: home as HomePageQueryResult,
    about: about as AboutQueryResult | null,
    extras: extras as HomeExtrasQueryResult | null,
  };
});

export const getProjects = createServerFn({ method: 'GET' }).handler(
  async ({ request }): Promise<GetAllProjectsResult> => {
    return fetchSanity(request, getAllProjects);
  },
);

export const getProject = createServerFn({ method: 'GET' })
  .validator(slugInput)
  .handler(async ({ data, request }) => {
    return fetchSanity(request, projectQuery, { slug: data.slug });
  });

export const getPaintings = createServerFn({ method: 'GET' }).handler(async ({ request }) => {
  const count = ((await fetchSanity<number>(request, getPaintingsCount)) as number) || 0;
  const end = count > 0 ? count : 500;

  return fetchSanity<GetPaginatedPaintingsResult>(request, getPaginatedPaintings, {
    start: 0,
    end,
  });
});

export const getPainting = createServerFn({ method: 'GET' })
  .validator(slugInput)
  .handler(async ({ data, request }) => {
    const painting = (await fetchSanity(request, paintingQuery, {
      slug: data.slug,
    })) as unknown as {
      _id: string;
      slug?: string | null;
      title: string;
      description?: string | null;
      paintedAt?: string | null;
      image?: RawPaintingImage | null;
      images?: RawPaintingImage[] | null;
      tagsV2?: Array<{ name: string | null }> | null;
      video?: string | null;
      redbubbleUrl?: string | null;
      gelatoUrl?: string | null;
      format?: string | null;
      viewsCount?: number | null;
      likesCount?: number | null;
      isNSFW?: boolean | null;
      isFanArt?: boolean | null;
    } | null;

    if (!painting) return null;

    const allRawImages = [painting.image, ...(painting.images || [])].filter(Boolean);
    const seenRefs = new Set<string>();
    const dedupedImages = allRawImages.filter(img => {
      const ref = img?.asset?._ref;
      if (!ref || seenRefs.has(ref)) return false;
      seenRefs.add(ref);
      return true;
    });

    const mapImage = (img: RawPaintingImage): PaintingDetailImage => {
      const width = img?.width ?? null;
      const height = img?.height ?? null;
      const builder = urlForImage(img as Parameters<typeof urlForImage>[0]);
      return {
        url: builder.width(1600).fit('max').auto('format').quality(90).url(),
        srcSet: buildSrcSet([640, 960, 1280, 1600], w =>
          builder.width(w).fit('max').auto('format').quality(85).url(),
        ),
        thumbUrl: builder.width(128).height(128).fit('crop').format('webp').quality(70).url(),
        glowUrl: builder.width(320).fit('max').format('webp').quality(50).url(),
        lqip: img?.lqip || null,
        aspectRatio: img?.aspectRatio || 1,
        width,
        height,
        hasAlpha: img?.hasAlpha ?? false,
        palette: img?.palette ?? null,
        assetRef: img?.asset?._ref ?? null,
      };
    };

    const tagNames = painting.tagsV2?.map(t => t?.name).filter(Boolean) ?? [];

    let relatedPaintings: PaintingDetailData['relatedPaintings'] = [];
    if (tagNames.length > 0) {
      const rawRelated =
        (await fetchSanity<RawRelatedPainting[] | null>(
          request,
          `*[_type == "painting" && slug.current != $slug && isNSFW != true && count((tagsV2[]->name)[@ in $tagNames]) > 0]
          | order(paintedAt desc) [0...4] {
            _id,
            title,
            format,
            "slug": slug.current,
            image {
              ...,
              "lqip": asset->metadata.lqip,
              "aspectRatio": asset->metadata.dimensions.aspectRatio
            }
          }`,
          { slug: data.slug, tagNames },
        )) ?? [];

      relatedPaintings = rawRelated
        .filter(p => p?.slug)
        .map(p => ({
          _id: p._id,
          slug: p.slug as string,
          title: p.title ?? 'Painting',
          format: p.format ?? null,
          aspectRatio: p.image?.aspectRatio ?? null,
          imageUrl: p.image ? urlForImage(p.image).width(600).fit('max').url() : null,
          lqip: p.image?.lqip ?? null,
        }));
    }

    return {
      _id: painting._id,
      slug: painting.slug ?? data.slug,
      title: painting.title,
      description: painting.description || '',
      paintedAt: painting.paintedAt || '',
      images: dedupedImages.map(mapImage),
      tags: tagNames,
      tagsV2: painting.tagsV2 ?? [],
      video: painting.video || null,
      redbubbleUrl: painting.redbubbleUrl || null,
      gelatoUrl: painting.gelatoUrl || null,
      format: (painting.format as 'landscape' | 'portrait' | 'square') || 'square',
      viewsCount: painting.viewsCount || 0,
      likesCount: painting.likesCount || 0,
      isNSFW: painting.isNSFW === true,
      isFanArt: painting.isFanArt === true,
      relatedPaintings,
    } satisfies PaintingDetailData;
  });

export const getFooterData = createServerFn({ method: 'GET' }).handler(async ({ request }) => {
  const [settings, about] = await Promise.all([
    fetchSanity(request, settingsQuery),
    fetchSanity(request, aboutQuery),
  ]);

  return {
    socialLinks: about?.socialLinks ?? settings?.socialLinks ?? null,
    jobTitle: about?.jobTitle ?? null,
    heroSubtitle: about?.heroSubtitle ?? null,
    ctaLabel: about?.ctaButtonText ?? null,
    ctaHref: about?.ctaButtonUrl ?? null,
    previewEnabled: isPreviewEnabled(request),
  };
});

export const getVideos = createServerFn({ method: 'GET' }).handler(async ({ request }) => {
  return fetchSanity(request, getAllVideos);
});

export const getVideo = createServerFn({ method: 'GET' })
  .validator(slugInput)
  .handler(async ({ data, request }) => {
    return fetchSanity(request, videoBySlugQuery, {
      slug: data.slug,
    });
  });

export const getPhotographyList = createServerFn({ method: 'GET' }).handler(async ({ request }) => {
  return (await fetchSanity(request, photographyListQuery)) ?? [];
});

export const getPhotography = createServerFn({ method: 'GET' })
  .validator(slugInput)
  .handler(async ({ data, request }) => {
    return fetchSanity(request, photographyQuery, {
      slug: data.slug,
    });
  });

export const getRecipes = createServerFn({ method: 'GET' }).handler(async ({ request }) => {
  return (await fetchSanity(request, getAllRecipes)) ?? [];
});

export const getRecipeBySlug = createServerFn({ method: 'GET' })
  .validator(slugInput)
  .handler(async ({ data, request }) => {
    return fetchSanity(request, getRecipe, { slug: data.slug });
  });

export const getPresentations = createServerFn({ method: 'GET' }).handler(async ({ request }) => {
  return (await fetchSanity(request, allPresentationsQuery)) ?? [];
});

export const getPresentation = createServerFn({ method: 'GET' })
  .validator(slugInput)
  .handler(async ({ data, request }) => {
    return fetchSanity(request, presentationQuery, {
      slug: data.slug,
    });
  });

export const getAbout = createServerFn({ method: 'GET' }).handler(async ({ request }) => {
  return fetchSanity(request, aboutQuery);
});

export const getAboutTravelPhotography = createServerFn({ method: 'GET' }).handler(
  async ({ request }) => {
    return (await fetchSanity(request, aboutTravelPhotographyQuery)) ?? [];
  },
);

export const getSettings = createServerFn({ method: 'GET' }).handler(async ({ request }) => {
  return fetchSanity(request, settingsQuery);
});

export const getSitemapEntries = createServerFn({ method: 'GET' }).handler(async ({ request }) => {
  return (await fetchSanity(request, indexableContentSlugs)) ?? [];
});

export const getPreviewStatus = createServerFn({ method: 'GET' }).handler(async ({ request }) => ({
  enabled: isPreviewEnabled(request),
}));

export interface RandomPainting {
  _id: string;
  slug: string;
  title: string | null;
  url: string;
  aspectRatio: number;
}

const RANDOM_PAINTING_FILTER =
  '_type == "painting" && defined(slug.current) && defined(image.asset) && isNSFW != true';

/** Picks one random, safe-for-work painting (used by the /paint-reveal test page). */
export const getRandomPainting = createServerFn({ method: 'GET' }).handler(
  async ({ request }): Promise<RandomPainting | null> => {
    const count = (await fetchSanity<number>(request, `count(*[${RANDOM_PAINTING_FILTER}])`)) || 0;
    if (count === 0) return null;
    const painting = await fetchSanity<{
      _id: string;
      slug: string;
      title: string | null;
      image: Parameters<typeof urlForImage>[0] & { aspectRatio?: number | null };
    } | null>(
      request,
      `*[${RANDOM_PAINTING_FILTER}] | order(_id asc) [$index] {
        _id, "slug": slug.current, title,
        image { ..., "aspectRatio": asset->metadata.dimensions.aspectRatio }
      }`,
      { index: Math.floor(Math.random() * count) },
    );
    if (!painting?.image) return null;
    return {
      _id: painting._id,
      slug: painting.slug,
      title: painting.title,
      url: urlForImage(painting.image).width(2000).auto('format').quality(85).url(),
      aspectRatio: painting.image.aspectRatio || 4 / 3,
    };
  },
);

export { imageUrl };
