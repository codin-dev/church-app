// No script-src yet: Next.js inline scripts would need nonces. These directives cannot break the app.
const SECURITY_HEADERS = [
  { key: 'Content-Security-Policy', value: "frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'" },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  // Browsers ignore it over plain HTTP (the first setup on an IP address), so it only pins HTTPS once it is in use
  { key: 'Strict-Transport-Security', value: 'max-age=31536000' },
];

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
        // Security headers for every page. The app is never shown inside another site's frame, and it keeps
        // its tokens in localStorage, so a page must not be framed, sniffed or allowed to load plugins.
        source: '/:path*',
        headers: SECURITY_HEADERS,
      },
      {
        // The reset link carries its token in the URL: never send it on to another site
        source: '/reset-password',
        headers: [{ key: 'Referrer-Policy', value: 'no-referrer' }],
      },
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
