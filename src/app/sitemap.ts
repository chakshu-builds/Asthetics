import type { MetadataRoute } from 'next';
import { getPublicSiteUrl } from '@/lib/config/siteUrl';

export default function sitemap(): MetadataRoute.Sitemap {
  const baseUrl = getPublicSiteUrl();
  return [
    {
      url: `${baseUrl}/`,
      changeFrequency: 'daily',
      priority: 1.0,
    },
    {
      url: `${baseUrl}/reserve`,
      changeFrequency: 'daily',
      priority: 0.9,
    },
  ];
}
