/** @type {import('next').NextConfig} */
const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000';

// Identificador del despliegue: versiona el service worker y sus caches.
// En CI/produccion se puede fijar con BUILD_ID (por ejemplo, el hash del commit).
const buildId = process.env.BUILD_ID || Date.now().toString(36);

const nextConfig = {
  reactStrictMode: true,
  // NEXT_OUTPUT=standalone genera una carpeta autosuficiente (sin node_modules completo)
  // para hostings con poco disco; ver deploy/alwaysdata/build-web.sh.
  output: process.env.NEXT_OUTPUT === 'standalone' ? 'standalone' : undefined,
  env: { NEXT_PUBLIC_BUILD_ID: buildId },
  // Sin optimizador de imagenes en el servidor (la app usa <img> y fotos ya en WebP).
  images: { unoptimized: true },
  async headers() {
    return [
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
