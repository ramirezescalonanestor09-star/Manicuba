/** @type {import('next').NextConfig} */
const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000';

// Identificador del despliegue: versiona el service worker y sus caches.
// En CI/produccion se puede fijar con BUILD_ID (por ejemplo, el hash del commit).
const buildId = process.env.BUILD_ID || Date.now().toString(36);

const nextConfig = {
  reactStrictMode: true,
  env: { NEXT_PUBLIC_BUILD_ID: buildId },
  async headers() {
    return [
      {
        // Basicos para todas las paginas: no se puede incrustar el panel en otra web, el
        // navegador no adivina tipos de archivo y los enlaces con llave no viajan a terceros.
        source: '/:path*',
        headers: [
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
        ],
      },
      {
        // El navegador debe revisar siempre si el service worker cambio.
        source: '/sw.js',
        headers: [{ key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' }],
      },
    ];
  },
  async rewrites() {
    return [
      // Media/uploads servidos por Django MEDIA_URL via API.
      { source: '/files/:path*', destination: `${apiUrl}/media/:path*` },
    ];
  },
};

module.exports = nextConfig;
