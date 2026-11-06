import type { MetadataRoute } from 'next';
import { getChurchIdentity, churchIconSrc, FALLBACK_CHURCH_SHORT_NAME, FALLBACK_CHURCH_TITLE } from '@/lib/churchIdentity';

// Read from the API at request time, never baked at build time.
export const dynamic = 'force-dynamic';

export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const church = await getChurchIdentity();
  return {
    id: '/',
    name: church.name || FALLBACK_CHURCH_TITLE,
    short_name: church.shortName || FALLBACK_CHURCH_SHORT_NAME,
    description: church.name
      ? `Portalul online: ${church.name}.`
      : 'Portalul online al bisericii.',
    lang: 'ro',
    start_url: '/dashboard',
    scope: '/',
    display: 'standalone',
    background_color: '#f8fafc',
    theme_color: church.primaryColor,
    icons: church.logoVersion ? [
      { src: churchIconSrc('192', church), sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: churchIconSrc('512', church), sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: churchIconSrc('maskable-512', church), sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ] : [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
