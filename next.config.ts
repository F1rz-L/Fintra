import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    agentFeedback: true,
  },
  cacheComponents: true,
  partialPrefetching: true,
  
  async rewrites() {
    return [
      {
        source: '/api/proxy/:path*',
        destination: 'https://api.dyvafintrack.my.id/api/v1/:path*',
      },
    ];
  },
};

export default nextConfig;