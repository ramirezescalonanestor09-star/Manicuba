/** @type {import('next').NextConfig} */
const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000';

const nextConfig = {
  reactStrictMode: true,
  async rewrites() {
    return [
      // Media/uploads servidos por Django MEDIA_URL via API.
      { source: '/files/:path*', destination: `${apiUrl}/media/:path*` },
    ];
  },
};

module.exports = nextConfig;
