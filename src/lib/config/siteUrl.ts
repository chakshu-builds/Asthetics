/**
 * Resolves the canonical public origin for metadata, sitemaps, structured data,
 * and customer reservation management links.
 *
 * Priority: NEXT_PUBLIC_SITE_URL -> APP_BASE_URL -> VERCEL_PROJECT_PRODUCTION_URL -> localhost fallback.
 */
export function getPublicSiteUrl(): string {
  const raw =
    process.env.NEXT_PUBLIC_SITE_URL?.trim() ||
    process.env.APP_BASE_URL?.trim() ||
    (process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL.trim()}`
      : '') ||
    'http://localhost:3000';

  return raw.replace(/\/+$/, '');
}
