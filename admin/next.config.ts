import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Site statique : servi tel quel par n'importe quel hébergement (aucun serveur Node requis).
  output: 'export',
  trailingSlash: true,
  basePath: process.env.NEXT_PUBLIC_BASE_PATH || undefined,
  images: { unoptimized: true },
};

export default nextConfig;
