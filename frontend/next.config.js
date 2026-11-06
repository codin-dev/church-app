/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // experimental: {
  //   // Workaround for Next.js 15 React Client Manifest issues
  //   serverActions: {
  //     bodySizeLimit: '2mb',
  //   },
  // },
  // // Skip prerendering for dashboard pages to avoid Client Manifest issues
  // skipTrailingSlashRedirect: true,
  // skipMiddlewareUrlNormalize: true,

  // Prevent reverse proxies (Coolify/Nginx/Traefik) from caching HTML pages.
  // Next.js static assets in /_next/static/ are content-hashed and safe to
  // cache forever, but HTML must always be fetched fresh so the browser loads
  // the correct chunk filenames from the latest build.
  async headers() {
    return [
      {
        // Match all routes except Next.js static assets and images
        source: '/((?!_next/static|_next/image|favicon.ico).*)',
        headers: [
          {
            key: 'Cache-Control',
            value: 'no-store',
          },
        ],
      },
      {
        // Project pages are shared by link only (see src/app/proiecte/layout.tsx).
        source: '/proiecte/:path*',
        headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow, noarchive' }],
      },
    ];
  },
}

module.exports = nextConfig
