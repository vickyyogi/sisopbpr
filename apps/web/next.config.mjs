const nextConfig = {
  poweredByHeader: false,
  logging: {
    incomingRequests: { ignore: [/^\/api\/v1\/auth(?:\/|$)/] },
  },
  async rewrites() {
    return [
      {
        source: '/api/v1/auth/:path*',
        destination: 'http://127.0.0.1:3001/api/v1/auth/:path*',
      },
    ];
  },
};

export default nextConfig;
